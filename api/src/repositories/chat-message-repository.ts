import { randomUUID } from 'node:crypto'
import type { ChatMention, ChatSenderClass } from '@encore/contracts'

export type ChatMessageRecord = {
  id: string
  roomId: string
  accountId: string
  senderClass: ChatSenderClass
  senderName: string
  text: string
  mentions: ChatMention[]
  createdAt: string
}

export type NewChatMessage = {
  id?: string
  roomId: string
  accountId: string
  senderClass: ChatSenderClass
  senderName: string
  text: string
  mentions?: ChatMention[]
  createdAt?: string
}

export interface ChatMessageRepository {
  saveMessage(message: ChatMessageRecord | NewChatMessage): Promise<ChatMessageRecord>
  findRecentMessages(roomId: string, limit?: number): Promise<ChatMessageRecord[]>
  deleteByRoom(roomId: string): Promise<number>
  deleteByAccount(accountId: string): Promise<number>
}

export class InMemoryChatMessageRepository implements ChatMessageRepository {
  private messages: ChatMessageRecord[] = []

  async saveMessage(message: ChatMessageRecord | NewChatMessage): Promise<ChatMessageRecord> {
    const record: ChatMessageRecord = {
      id: message.id ?? randomUUID(),
      roomId: message.roomId,
      accountId: message.accountId,
      senderClass: message.senderClass,
      senderName: message.senderName,
      text: message.text,
      mentions: message.mentions ?? [],
      createdAt: message.createdAt ?? new Date().toISOString(),
    }
    this.messages.push(record)
    return record
  }

  async findRecentMessages(roomId: string, limit = 50): Promise<ChatMessageRecord[]> {
    const roomMessages = this.messages
      .filter((msg) => msg.roomId === roomId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    return limit > 0 ? roomMessages.slice(-limit) : []
  }

  async deleteByRoom(roomId: string): Promise<number> {
    const before = this.messages.length
    this.messages = this.messages.filter((msg) => msg.roomId !== roomId)
    return before - this.messages.length
  }

  async deleteByAccount(accountId: string): Promise<number> {
    const before = this.messages.length
    this.messages = this.messages.filter((msg) => msg.accountId !== accountId)
    return before - this.messages.length
  }
}
