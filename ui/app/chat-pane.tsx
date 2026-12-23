'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  MAX_CHAT_MESSAGE_LENGTH,
  type DjChatActionCard,
  type DjChatMessage,
  type Party,
} from '@encore/contracts'
import {
  ChatClient,
  appendDjMention,
  getSenderAttribution,
  mergeChatMessages,
  queueSuggestionAction,
  acceptRunningOrderAction,
  type ChatConnectionStatus,
} from './chat'

export type Keys = { guest: string; host?: string }

export type ChatPaneProps = {
  roomId: string
  djName: string
  keys?: Keys
  callApi: <T>(path: string, keys?: Keys, body?: object, method?: string) => Promise<T>
  onPartyUpdated?: (party: Party) => void
}

function formatChatTime(createdAt: string): string {
  try {
    const d = new Date(createdAt)
    if (isNaN(d.getTime())) return ''
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function ActionCardButton({
  status,
  pendingLabel,
  activeLabel,
  completedLabel,
  onClick,
}: {
  status?: 'queuing' | 'queued' | 'failed'
  pendingLabel: string
  activeLabel: string
  completedLabel: string
  onClick: () => void
}) {
  const isQueued = status === 'queued'
  const isQueuing = status === 'queuing'
  return (
    <button
      type="button"
      className="chat-action-button play"
      disabled={isQueuing || isQueued}
      onClick={onClick}
    >
      {isQueued ? completedLabel : isQueuing ? pendingLabel : activeLabel}
    </button>
  )
}

export function ChatPane({ roomId, djName, keys, callApi, onPartyUpdated }: ChatPaneProps) {
  const [messages, setMessages] = useState<DjChatMessage[]>([])
  const [status, setStatus] = useState<ChatConnectionStatus>('disconnected')
  const [humansPresent, setHumansPresent] = useState(1)
  const [isDjTyping, setIsDjTyping] = useState(false)
  const [draftText, setDraftText] = useState('')
  const [cardStatusMap, setCardStatusMap] = useState<
    Record<string, 'queuing' | 'queued' | 'failed'>
  >({})

  const clientRef = useRef<ChatClient | null>(null)
  const messagesEndRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  // Initialize and manage WebSocket ChatClient for the room
  useEffect(() => {
    if (!roomId) return

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const url = `${protocol}//${window.location.host}/api/party/chat?room=${encodeURIComponent(roomId)}`

    const client = new ChatClient({
      url,
      djName,
      onMessage: (msg) => {
        if (!msg.dj || msg.dj === djName) {
          setMessages((prev) => mergeChatMessages(prev, [msg]))
        }
      },
      onPresence: (count) => {
        setHumansPresent(count)
      },
      onStatusChange: (nextStatus) => {
        setStatus(nextStatus)
      },
      onTypingChange: (typing) => {
        setIsDjTyping(typing)
      },
    })

    clientRef.current = client
    client.connect()

    return () => {
      client.disconnect()
      clientRef.current = null
    }
  }, [roomId])

  // Keep active DJ name updated on the client for mention parsing and addressing
  useEffect(() => {
    clientRef.current?.setDjName(djName)
    if (!roomId) return
    let active = true
    callApi<{ messages: DjChatMessage[] }>(`party/messages?dj=${encodeURIComponent(djName)}`, keys)
      .then((data) => {
        if (active && Array.isArray(data.messages)) {
          setMessages(data.messages)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [roomId, djName, keys])

  // Auto-scroll to bottom as new messages arrive or typing changes
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isDjTyping])

  const handleSend = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = draftText.trim()
    if (!trimmed || !clientRef.current) return
    const sent = clientRef.current.send(trimmed)
    if (sent) {
      setDraftText('')
    }
  }

  const handleMentionClick = () => {
    setDraftText((prev) => appendDjMention(prev, djName))
    inputRef.current?.focus()
  }

  const handleActionCardClick = async (cardKey: string, card: DjChatActionCard) => {
    setCardStatusMap((prev) => ({ ...prev, [cardKey]: 'queuing' }))
    try {
      let updated: Party
      if (card.type === 'queue_suggestion') {
        updated = await queueSuggestionAction(callApi, keys, card)
      } else {
        updated = await acceptRunningOrderAction(callApi, keys, card)
      }
      setCardStatusMap((prev) => ({ ...prev, [cardKey]: 'queued' }))
      if (onPartyUpdated && updated) {
        onPartyUpdated(updated)
      }
    } catch {
      setCardStatusMap((prev) => ({ ...prev, [cardKey]: 'failed' }))
    }
  }

  return (
    <aside className="chat-pane" aria-label="Room chat" data-testid="chat-pane">
      <div className="chat-pane-header">
        <h3>Room chat</h3>
        <span
          className="chat-presence"
          title={`${humansPresent} participant${humansPresent === 1 ? '' : 's'} connected`}
        >
          <i className={`presence-dot ${status === 'connected' ? 'online' : 'connecting'}`} />
          {humansPresent} online
        </span>
      </div>

      <div
        className="chat-pane-messages"
        role="log"
        aria-live="polite"
        aria-label="Party chat stream"
      >
        {messages.length === 0 ? (
          <p className="chat-empty">No messages yet. Say hello or mention @{djName}!</p>
        ) : (
          messages.map((msg) => {
            const attr = getSenderAttribution(msg)
            return (
              <div
                key={msg.id}
                className={`chat-message chat-message-${msg.sender}`}
                data-testid={`chat-message-${msg.id}`}
              >
                <div className="chat-message-header">
                  <span className="chat-sender-name">{attr.displayName}</span>
                  {attr.badge && <span className="dj-badge">{attr.badge}</span>}
                  <time className="chat-time">{formatChatTime(msg.createdAt)}</time>
                </div>
                <p className="chat-text">{msg.text}</p>
                {msg.actionCard && (
                  <div className="chat-action-card" data-testid="chat-action-card">
                    {msg.actionCard.type === 'queue_suggestion' ? (
                      <>
                        <span className="action-card-label">DJ Suggestion</span>
                        <div className="action-card-track">
                          <strong>{msg.actionCard.track.title}</strong>
                          <span className="action-card-artist">{msg.actionCard.track.artist}</span>
                        </div>
                        {msg.actionCard.reason && (
                          <small className="action-card-reason">{msg.actionCard.reason}</small>
                        )}
                        <ActionCardButton
                          status={cardStatusMap[msg.id]}
                          activeLabel="Queue suggestion"
                          pendingLabel="Queuing…"
                          completedLabel="Queued"
                          onClick={() => handleActionCardClick(msg.id, msg.actionCard!)}
                        />
                      </>
                    ) : (
                      <>
                        <span className="action-card-label">Running Order</span>
                        <ul className="action-card-running-order">
                          {msg.actionCard.tracks.map((t, idx) => (
                            <li key={t.id || idx}>
                              <strong>{t.title}</strong> · {t.artist}
                            </li>
                          ))}
                        </ul>
                        {msg.actionCard.reason && (
                          <small className="action-card-reason">{msg.actionCard.reason}</small>
                        )}
                        <ActionCardButton
                          status={cardStatusMap[msg.id]}
                          activeLabel="Accept running order"
                          pendingLabel="Accepting…"
                          completedLabel="Running order accepted"
                          onClick={() => handleActionCardClick(msg.id, msg.actionCard!)}
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}
        {isDjTyping && (
          <div className="chat-typing-indicator" role="status" aria-live="polite">
            <span className="typing-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="typing-text">{djName} is typing…</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <form className="chat-input-form" onSubmit={handleSend}>
        <div className="chat-input-toolbar">
          <button
            type="button"
            className="mention-affordance"
            aria-label={`Mention @${djName}`}
            onClick={handleMentionClick}
          >
            Mention @{djName}
          </button>
          {status === 'reconnecting' && (
            <span className="chat-reconnecting-status" role="status">
              Reconnecting…
            </span>
          )}
        </div>
        <div className="chat-input-row">
          <input
            ref={inputRef}
            type="text"
            className="chat-input"
            placeholder={`Message party or mention @${djName}…`}
            aria-label="Chat message"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            maxLength={MAX_CHAT_MESSAGE_LENGTH}
          />
          <button
            type="submit"
            className="chat-send-button play"
            disabled={!draftText.trim() || status !== 'connected'}
          >
            Send
          </button>
        </div>
      </form>
    </aside>
  )
}
