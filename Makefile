SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

# ANSI colour definitions
CYAN    := \033[1;36m
YELLOW  := \033[1;33m
GREEN   := \033[0;32m
MAGENTA := \033[0;35m
RESET   := \033[0m
DIM     := \033[2m
BOLD    := \033[1m

# Intercept positional service argument for multi-target commands
# Examples: make up db, make down api, make restart ui, make logs db
SUPPORTED_CMD_ARGS := up down restart build logs deploy
ifeq ($(filter $(firstword $(MAKECMDGOALS)),$(SUPPORTED_CMD_ARGS)),$(firstword $(MAKECMDGOALS)))
  SERVICE_RAW := $(wordlist 2,$(words $(MAKECMDGOALS)),$(MAKECMDGOALS))
  ifneq ($(strip $(SERVICE_RAW)),)
    .PHONY: $(SERVICE_RAW)
    $(SERVICE_RAW):
	@:
  endif
endif

# Map user input (ui, api, app, db, postgres) to Docker Compose service names
define resolve_compose_service
$(strip $(if $(filter $(1),db DB postgres POSTGRES),postgres,\
  $(if $(filter $(1),ui UI api API app APP encore ENCORE),encore,\
  $(if $(strip $(1)),UNKNOWN,ALL))))
endef

TARGET_SERVICE := $(call resolve_compose_service,$(firstword $(SERVICE_RAW)))

.PHONY: help up down restart build deploy ps reset env clean db-shell db-status db-migrate db-rollback logs status app-shell check test e2e lint scan-secrets scan-duplication

HOME_DEPLOY_SSH ?= encore-home
export HOME_DEPLOY_SSH

## check: Run Prettier, ESLint, TypeScript, duplication scan, unit tests, and production build
check:
	@npm run check

## lint: Run ESLint across all TypeScript and JavaScript files
lint:
	@npm run lint

## scan-secrets: Run Gitleaks secret detection across repository
scan-secrets:
	@npm run scan:secrets

## scan-duplication: Run jscpd structural duplication scanner
scan-duplication:
	@npm run scan:duplication

## help: Display this help message
help:
	@printf "  $(CYAN)$(BOLD)🎵 Encore — Local Stack Management$(RESET)\n\n"
	@printf "  $(BOLD)Usage:$(RESET) make $(GREEN)<command>$(RESET) $(MAGENTA)[service]$(RESET)\n\n"
	@printf "  $(YELLOW)$(BOLD)🚀 Stack & Service Lifecycle$(RESET)\n"
	@printf "    $(GREEN)%-16s$(RESET) Spin up stack or service $(MAGENTA)(services: ui, api, db)$(RESET) $(DIM)[default: all]$(RESET)\n" "up [service]"
	@printf "    $(GREEN)%-16s$(RESET) Stop stack or service $(MAGENTA)(services: ui, api, db)$(RESET) $(DIM)[default: all]$(RESET)\n" "down [service]"
	@printf "    $(GREEN)%-16s$(RESET) Restart stack or service $(MAGENTA)(services: ui, api, db)$(RESET) $(DIM)[default: all]$(RESET)\n" "restart [svc]"
	@printf "    $(GREEN)%-16s$(RESET) Build container image $(MAGENTA)(services: api, ui)$(RESET) $(DIM)[default: all]$(RESET)\n" "build [service]"
	@printf "    $(GREEN)%-16s$(RESET) Deploy a clean committed release to the configured home Docker host\n" "deploy home"
	@printf "    $(GREEN)%-16s$(RESET) Display container status, ports, and health checks\n" "ps"
	@printf "    $(GREEN)%-16s$(RESET) Full teardown $(DIM)(including database volumes)$(RESET) and fresh rebuild\n" "reset"
	@printf "\n"
	@printf "  $(YELLOW)$(BOLD)⚙️  Environment & Setup$(RESET)\n"
	@printf "    $(GREEN)%-16s$(RESET) Initialise .env with auto-generated secure keys if missing\n" "env"
	@printf "    $(GREEN)%-16s$(RESET) Remove local build artefacts and Next.js caches\n" "clean"
	@printf "\n"
	@printf "  $(YELLOW)$(BOLD)🗄️  Database & Migrations$(RESET)\n"
	@printf "    $(GREEN)%-16s$(RESET) Open an interactive psql shell in the PostgreSQL container\n" "db-shell"
	@printf "    $(GREEN)%-16s$(RESET) Show all applied Knex database migrations\n" "db-status"
	@printf "    $(GREEN)%-16s$(RESET) Run latest pending Knex migrations against PostgreSQL\n" "db-migrate"
	@printf "    $(GREEN)%-16s$(RESET) Roll back the most recent Knex migration batch\n" "db-rollback"
	@printf "\n"
	@printf "  $(YELLOW)$(BOLD)🔍 Observability & Diagnostics$(RESET)\n"
	@printf "    $(GREEN)%-16s$(RESET) Stream logs from all services or a specific one $(DIM)[default: all]$(RESET)\n" "logs [service]"
	@printf "    $(GREEN)%-16s$(RESET) Verify HTTP /api/health and database readiness\n" "status"
	@printf "    $(GREEN)%-16s$(RESET) Open an interactive shell inside the Encore container\n" "app-shell"
	@printf "\n"
	@printf "  $(YELLOW)$(BOLD)🧪 Verification & Quality Gates$(RESET)\n"
	@printf "    $(GREEN)%-16s$(RESET) Run Prettier, TypeScript, unit tests, and production build\n" "check"
	@printf "    $(GREEN)%-16s$(RESET) Run all unit and integration tests\n" "test"
	@printf "    $(GREEN)%-16s$(RESET) Run Playwright multi-context browser end-to-end tests\n" "e2e"
	@printf "\n"
	@printf "  $(CYAN)$(BOLD)Examples:$(RESET)\n"
	@printf "    $(DIM)make up                 # Start entire stack$(RESET)\n"
	@printf "    $(DIM)make down db            # Stop only PostgreSQL$(RESET)\n"
	@printf "    $(DIM)make restart api        # Restart only the Encore app$(RESET)\n"
	@printf "    $(DIM)make logs api           # Stream logs only from Encore$(RESET)\n"
	@printf "    $(DIM)make build              # Rebuild container images$(RESET)\n"
	@printf "    $(DIM)make deploy home        # Deploy committed HEAD over SSH$(RESET)\n"
	@printf "\n"

## env: Initialise .env from .env.example with secure generated tokens if unset
env:
	@node -e '\
		const fs = require("node:fs");\
		const crypto = require("node:crypto");\
		let env = fs.existsSync(".env") ? fs.readFileSync(".env", "utf8") : fs.readFileSync(".env.example", "utf8");\
		let updated = false;\
		if (!/POSTGRES_PASSWORD=[^\s]+/.test(env)) {\
			const pass = crypto.randomBytes(24).toString("hex");\
			env = env.replace(/^POSTGRES_PASSWORD=.*$$/m, "POSTGRES_PASSWORD=" + pass);\
			updated = true;\
		}\
		if (!/ENCORE_TOKEN_KEY=[^\s]+/.test(env) || env.includes("ENCORE_TOKEN_KEY=encore-dev-token-encryption-secret-32b")) {\
			const key = crypto.randomBytes(32).toString("hex");\
			if (/^ENCORE_TOKEN_KEY=.*$$/m.test(env)) {\
				env = env.replace(/^ENCORE_TOKEN_KEY=.*$$/m, "ENCORE_TOKEN_KEY=" + key);\
			} else {\
				env += "\nENCORE_TOKEN_KEY=" + key + "\n";\
			}\
			updated = true;\
		}\
		fs.writeFileSync(".env", env);\
		if (updated) console.log("✓ Synchronised .env with required secrets (POSTGRES_PASSWORD, ENCORE_TOKEN_KEY)");\
	'

## up: Build and spin up the full stack or a specific service (ui, api, db)
up: env
ifeq ($(TARGET_SERVICE),UNKNOWN)
	@printf "$(YELLOW)Error: Unknown service '$(firstword $(SERVICE_RAW))'. Valid services are: ui, api, db (or omit for entire stack).$(RESET)\n" && exit 1
else ifeq ($(TARGET_SERVICE),postgres)
	@printf "$(CYAN)Starting PostgreSQL database container...$(RESET)\n"
	@docker compose up -d postgres
	@printf "$(GREEN)✓ PostgreSQL running on port 5433$(RESET)\n"
else ifeq ($(TARGET_SERVICE),encore)
	@printf "$(CYAN)Building and starting Encore application container...$(RESET)\n"
	@docker compose up -d --build encore
	@printf "$(GREEN)✓ Encore running at http://127.0.0.1:3000$(RESET)\n"
else
	@printf "$(CYAN)Building and deploying full Encore stack...$(RESET)\n"
	@docker compose up -d --build
	@printf "$(GREEN)✓ Full stack deployed: Encore at http://127.0.0.1:3000 | PostgreSQL at 127.0.0.1:5433$(RESET)\n"
endif

## down: Stop and remove stack or a specific service (ui, api, db)
down:
ifeq ($(TARGET_SERVICE),UNKNOWN)
	@printf "$(YELLOW)Error: Unknown service '$(firstword $(SERVICE_RAW))'. Valid services are: ui, api, db (or omit for entire stack).$(RESET)\n" && exit 1
else ifeq ($(TARGET_SERVICE),postgres)
	@printf "$(CYAN)Stopping PostgreSQL container...$(RESET)\n"
	@docker compose stop postgres && docker compose rm -f postgres
	@printf "$(GREEN)✓ PostgreSQL container stopped$(RESET)\n"
else ifeq ($(TARGET_SERVICE),encore)
	@printf "$(CYAN)Stopping Encore container...$(RESET)\n"
	@docker compose stop encore && docker compose rm -f encore
	@printf "$(GREEN)✓ Encore container stopped$(RESET)\n"
else
	@printf "$(CYAN)Tearing down full stack...$(RESET)\n"
	@docker compose down
	@printf "$(GREEN)✓ Full stack stopped$(RESET)\n"
endif

## restart: Restart stack or a specific service (ui, api, db)
restart:
ifeq ($(TARGET_SERVICE),UNKNOWN)
	@printf "$(YELLOW)Error: Unknown service '$(firstword $(SERVICE_RAW))'. Valid services are: ui, api, db (or omit for entire stack).$(RESET)\n" && exit 1
else ifeq ($(TARGET_SERVICE),postgres)
	@printf "$(CYAN)Restarting PostgreSQL container...$(RESET)\n"
	@docker compose restart postgres
	@printf "$(GREEN)✓ PostgreSQL restarted$(RESET)\n"
else ifeq ($(TARGET_SERVICE),encore)
	@printf "$(CYAN)Restarting Encore container...$(RESET)\n"
	@docker compose restart encore
	@printf "$(GREEN)✓ Encore restarted$(RESET)\n"
else
	@printf "$(CYAN)Restarting full stack...$(RESET)\n"
	@docker compose restart
	@printf "$(GREEN)✓ Full stack restarted$(RESET)\n"
endif

## build: Build container images for all services or app
build:
ifeq ($(TARGET_SERVICE),postgres)
	@printf "$(DIM)PostgreSQL uses official postgres:17-alpine image; no local build required.$(RESET)\n"
else
	@printf "$(CYAN)Building Encore application image...$(RESET)\n"
	@docker compose build encore
	@printf "$(GREEN)✓ Encore image build complete$(RESET)\n"
endif

## deploy: Deploy committed HEAD to the home Docker host (make deploy home)
deploy:
ifeq ($(SERVICE_RAW),home)
	@./scripts/deploy-home.sh
else
	@printf "$(YELLOW)Error: Expected 'make deploy home'.$(RESET)\n" && exit 2
endif

## ps: Display container status, ports, and health checks
ps:
	@docker compose ps

## reset: Full teardown including database volumes and fresh rebuild
reset: env
	@printf "$(YELLOW)Resetting stack and removing database volumes...$(RESET)\n"
	@docker compose down -v
	@docker compose up -d --build
	@printf "$(GREEN)✓ Fresh stack deployed at http://127.0.0.1:3000$(RESET)\n"

## logs: Stream logs for all services or a specific one (e.g. make logs api)
logs:
ifeq ($(TARGET_SERVICE),UNKNOWN)
	@printf "$(YELLOW)Error: Unknown service '$(firstword $(SERVICE_RAW))'. Valid services are: ui, api, db (or omit for all).$(RESET)\n" && exit 1
else ifeq ($(TARGET_SERVICE),postgres)
	@docker compose logs -f postgres
else ifeq ($(TARGET_SERVICE),encore)
	@docker compose logs -f encore
else
	@docker compose logs -f
endif

## status: Check health endpoints of the app and PostgreSQL container
status:
	@printf "$(BOLD)Stack Health & Readiness:$(RESET)\n"
	@docker compose ps
	@printf "\n$(BOLD)Application Health Check (/api/health):$(RESET)\n"
	@curl -fsS http://127.0.0.1:3000/api/health 2>/dev/null && printf "  $(GREEN)✓ Encore HTTP endpoint responding (200 OK)$(RESET)\n" || printf "  $(YELLOW)⚠ Encore HTTP endpoint unreachable (container stopped or starting up — run 'make up' to start)$(RESET)\n"
	@printf "\n$(BOLD)PostgreSQL Readiness:$(RESET)\n"
	@docker compose exec postgres pg_isready -U encore -d encore 2>/dev/null && printf "  $(GREEN)✓ PostgreSQL accepting connections$(RESET)\n" || printf "  $(YELLOW)⚠ PostgreSQL not accepting connections$(RESET)\n"

## db-shell: Open an interactive psql session in the PostgreSQL container
db-shell:
	@docker compose exec postgres psql -U encore -d encore

## db-status: Inspect applied migrations in knex_migrations table
db-status:
	@docker compose exec postgres psql -U encore -d encore -c "SELECT id, name, batch, migration_time FROM knex_migrations ORDER BY id ASC;"

## db-migrate: Run latest pending Knex migrations against PostgreSQL
db-migrate:
	@docker compose exec encore npm run migrate:latest

## db-rollback: Roll back the most recent Knex migration batch
db-rollback:
	@docker compose exec encore npm run migrate:rollback

## app-shell: Open an interactive shell inside the Encore container
app-shell:
	@docker compose exec -it encore sh

## clean: Clean local build artefacts and caches
clean:
	@printf "$(CYAN)Cleaning local build caches...$(RESET)\n"
	@rm -rf ui/.next ui/out
	@printf "$(GREEN)✓ Clean complete$(RESET)\n"

## test: Run unit and integration tests
test:
	@npm test

## e2e: Run Playwright multi-context browser end-to-end tests
e2e:
	@npm run test:e2e
