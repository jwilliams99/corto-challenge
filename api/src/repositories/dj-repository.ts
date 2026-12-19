import { randomBytes } from 'node:crypto'
import type { Knex } from 'knex'
import type { CustomDj, CreateDjInput, UpdateDjInput } from '@encore/contracts'

export type DjRecord = CustomDj

export interface DjRepository {
  listByAccount(accountId: string): Promise<DjRecord[]>
  findById(id: string, accountId: string): Promise<DjRecord | null>
  create(accountId: string, input: CreateDjInput): Promise<DjRecord>
  update(id: string, accountId: string, input: UpdateDjInput): Promise<DjRecord | null>
  delete(id: string, accountId: string): Promise<boolean>
  countByAccount(accountId: string): Promise<number>
}

function mapDjRow(row: Record<string, unknown>): DjRecord {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    name: String(row.name),
    prompt: row.prompt ? String(row.prompt) : null,
    style: String(row.style),
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  }
}

export class KnexDjRepository implements DjRepository {
  private readonly db: Knex

  constructor(db: Knex) {
    this.db = db
  }

  async listByAccount(accountId: string): Promise<DjRecord[]> {
    const rows = await this.db('custom_djs')
      .where({ account_id: accountId })
      .orderBy('created_at', 'asc')
    return rows.map(mapDjRow)
  }

  async findById(id: string, accountId: string): Promise<DjRecord | null> {
    const row = await this.db('custom_djs').where({ id, account_id: accountId }).first()
    return row ? mapDjRow(row) : null
  }

  async create(accountId: string, input: CreateDjInput): Promise<DjRecord> {
    const count = await this.countByAccount(accountId)
    if (count >= 3) {
      const err = new Error('Maximum of 3 custom DJs per account exceeded')
      ;(err as Error & { statusCode: number }).statusCode = 400
      throw err
    }
    const id = randomBytes(16).toString('base64url')
    const [row] = await this.db('custom_djs')
      .insert({
        id,
        account_id: accountId,
        name: input.name.trim(),
        prompt: input.prompt?.trim() || null,
        style: input.style?.trim() || 'General',
      })
      .returning('*')
    return mapDjRow(row)
  }

  async update(id: string, accountId: string, input: UpdateDjInput): Promise<DjRecord | null> {
    const updates: Record<string, unknown> = {
      updated_at: this.db.fn.now(),
    }
    if (input.name !== undefined) updates.name = input.name.trim()
    if (input.prompt !== undefined) updates.prompt = input.prompt.trim() || null
    if (input.style !== undefined) updates.style = input.style.trim() || 'General'

    const [row] = await this.db('custom_djs')
      .where({ id, account_id: accountId })
      .update(updates)
      .returning('*')
    return row ? mapDjRow(row) : null
  }

  async delete(id: string, accountId: string): Promise<boolean> {
    const count = await this.db('custom_djs').where({ id, account_id: accountId }).delete()
    return count > 0
  }

  async countByAccount(accountId: string): Promise<number> {
    const [{ count }] = await this.db('custom_djs').where({ account_id: accountId }).count()
    return Number(count)
  }
}

export class InMemoryDjRepository implements DjRepository {
  private readonly djs = new Map<string, DjRecord>()

  async listByAccount(accountId: string): Promise<DjRecord[]> {
    const res: DjRecord[] = []
    for (const dj of this.djs.values()) {
      if (dj.accountId === accountId) res.push({ ...dj })
    }
    return res.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  async findById(id: string, accountId: string): Promise<DjRecord | null> {
    const dj = this.djs.get(id)
    if (!dj || dj.accountId !== accountId) return null
    return { ...dj }
  }

  async create(accountId: string, input: CreateDjInput): Promise<DjRecord> {
    const count = await this.countByAccount(accountId)
    if (count >= 3) {
      const err = new Error('Maximum of 3 custom DJs per account exceeded')
      ;(err as Error & { statusCode: number }).statusCode = 400
      throw err
    }
    const id = randomBytes(16).toString('base64url')
    const nowIso = new Date().toISOString()
    const record: DjRecord = {
      id,
      accountId,
      name: input.name.trim(),
      prompt: input.prompt?.trim() || null,
      style: input.style?.trim() || 'General',
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    this.djs.set(id, record)
    return { ...record }
  }

  async update(id: string, accountId: string, input: UpdateDjInput): Promise<DjRecord | null> {
    const dj = this.djs.get(id)
    if (!dj || dj.accountId !== accountId) return null
    if (input.name !== undefined) dj.name = input.name.trim()
    if (input.prompt !== undefined) dj.prompt = input.prompt.trim() || null
    if (input.style !== undefined) dj.style = input.style.trim() || 'General'
    dj.updatedAt = new Date().toISOString()
    return { ...dj }
  }

  async delete(id: string, accountId: string): Promise<boolean> {
    const dj = this.djs.get(id)
    if (!dj || dj.accountId !== accountId) return false
    return this.djs.delete(id)
  }

  async countByAccount(accountId: string): Promise<number> {
    let count = 0
    for (const dj of this.djs.values()) {
      if (dj.accountId === accountId) count++
    }
    return count
  }
}
