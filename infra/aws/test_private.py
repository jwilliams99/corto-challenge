"""Pipe the locked R4 Terraform plan JSON here. Never print secret data."""
import base64
import json
import sys
import unittest

changes = json.load(sys.stdin)["resource_changes"]
resources = {item["address"]: item["change"]["after"]
             for item in changes
             if item["mode"] == "managed"}
signed = "sha256:8c5f14151785fe64da5160949a2496a0fd06cf10a3d9dac954693d4af442539b"


def task(name):
    name = "demo_postgres" if name == "postgres" else name
    key = f'module.ecs.aws_ecs_task_definition.{name}[0]'
    if key not in resources:
        raise AssertionError(f"Missing task {name}")
    return resources[key]


def container(name):
    return json.loads(task(name)["container_definitions"])[0]


class Runtime(unittest.TestCase):
    def test_existing_task_trust_is_unchanged(self):
        for item in changes:
            if item["type"] == "aws_iam_role" and item["change"]["before"] is not None:
                self.assertEqual(item["change"]["actions"], ["no-op"], item["address"])

    def test_no_nat_or_edge(self):
        self.assertTrue("module.vpc.aws_internet_gateway.main[0]" in resources)
        for key in resources:
            self.assertFalse(key.startswith(("module.alb", "module.acm", "module.waf", "module.iam")))
            self.assertFalse(any(t in key for t in ["aws_nat_gateway", "aws_eip.", "aws_secretsmanager_secret", "cloudflare_record"]))

    def test_demo_network_and_sizing(self):
        for name in ["postgres", "app"]:
            service = resources[f'module.ecs.aws_ecs_service.private["{name}"]']
            self.assertEqual(service["desired_count"], 1)
            self.assertEqual(service["deployment_minimum_healthy_percent"], 0)
            self.assertEqual(service["deployment_maximum_percent"], 100)
            self.assertTrue(service["network_configuration"][0]["assign_public_ip"])
            self.assertEqual(task(name)["runtime_platform"][0]["cpu_architecture"], "ARM64")
            self.assertEqual((task(name)["cpu"], task(name)["memory"]), ("256", "512"))
            sg = resources[f'module.security_groups.aws_security_group.{name}']
            self.assertEqual(len(sg["ingress"] or []), int(name == "postgres"))
            for rule in sg["ingress"] or []:
                self.assertFalse(rule["cidr_blocks"] or rule["ipv6_cidr_blocks"])
                self.assertEqual(rule["from_port"], 5432)
                self.assertEqual(rule["to_port"], 5432)
                self.assertEqual(rule["security_groups"], [resources["module.security_groups.aws_security_group.app"]["id"]])

    def test_encrypted_writer(self):
        self.assertTrue("module.ecs.aws_efs_file_system_policy.writer[0]" in resources)
        mount = task("postgres")["volume"][0]["efs_volume_configuration"][0]
        self.assertEqual(mount["transit_encryption"], "ENABLED")
        self.assertEqual(mount["authorization_config"][0]["iam"], "ENABLED")
        self.assertTrue(resources["module.efs[0].aws_efs_file_system.postgres"]["encrypted"])
        self.assertEqual(resources["module.efs[0].aws_efs_backup_policy.postgres"]["backup_policy"][0]["status"], "ENABLED")
        self.assertNotIn("postgres-data", [v["name"] for v in task("app")["volume"]])

    def test_immutable_postgres_release(self):
        db = container("postgres")
        self.assertEqual(db["user"], "70:70")
        url = resources["module.ecr.aws_ecr_repository.app"]["repository_url"]
        self.assertTrue(db["image"].startswith(url + "@sha256:"))
        self.assertRegex(db["image"], r"@sha256:[0-9a-f]{64}$")
        self.assertTrue(db["image"].endswith("@sha256:992a244c52a018218929d547dd39a436130b0a1ca56548d568a21d6b63611bc7"))
        self.assertFalse(db["image"].endswith("9124959a4a853dcfc415b43f7f57ba1b40cb44358498014d61bcc5dfc44e0767"))

    def test_trust_is_database_only(self):
        encoded = container("app")["command"][2].split(",", 1)[1]
        preloader = base64.b64decode(encoded).decode()
        self.assertNotIn("setDefaultCACertificates", preloader)
        self.assertIn("defaults.ssl = { ca, rejectUnauthorized: true }", preloader)

    def test_app_capabilities_match_ecs_defaults(self):
        capabilities = container("app")["linuxParameters"]["capabilities"]
        self.assertEqual(capabilities, {"add": [], "drop": ["ALL"]})

    def test_internal_tls(self):
        db = container("postgres")
        app = container("app")
        self.assertIn("hostssl", " ".join(db["command"]))
        self.assertIn("scram-sha-256", " ".join(db["command"]))
        self.assertTrue(app["image"].endswith("@" + signed))
        env = {e["name"]: e["value"] for e in app["environment"]}
        self.assertEqual(env["HOST"], "127.0.0.1")
        self.assertFalse(app.get("portMappings"))
        self.assertEqual(env["PGSSLMODE"], "verify-full")
        self.assertEqual(env["POSTGRES_HOST"], "postgres.encore-production.internal")
        self.assertEqual(env["POSTGRES_PORT"], "5432")
        self.assertNotIn("DATABASE_URL", env)
        self.assertNotEqual(env["POSTGRES_USER"], "postgres")

    def test_isolated_secrets_only(self):
        for name, scope, fields in [
            ("app", "app", {"POSTGRES_PASSWORD", "ENCORE_TOKEN_KEY", "TLS_CA_PEM"}),
            ("postgres", "db", {"POSTGRES_PASSWORD", "APP_PASSWORD", "TLS_CERT_PEM", "TLS_KEY_PEM"}),
        ]:
            config = container(name)
            self.assertEqual({v["name"] for v in config["secrets"]}, fields)
            for v in config["secrets"]:
                self.assertIn(":secret:encore-demo-r4-" + scope + "-", v["valueFrom"])
            self.assertFalse(any(e["name"] in fields for e in config["environment"]))


if __name__ == "__main__":
    unittest.main()
