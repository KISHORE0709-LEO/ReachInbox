'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import { Sparkles, Check, X, Wand2, AlertCircle, RefreshCw } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { fetchWithAuth } from '@/lib/api-client'

export interface WritingSuggestion {
  id: string
  type: 'grammar' | 'spelling' | 'clarity' | 'phrase'
  original: string
  replacement: string
  offset: number
  length: number
  message: string
  shortMessage?: string
}

export interface ActiveGhost {
  ghostText: string
  insertAt: number
  replaceLength?: number
  fullReplacement?: string
  type: 'grammar' | 'spelling' | 'clarity' | 'phrase'
  explanation: string
}

interface SmartComposeEditorProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  rows?: number
  className?: string
}

export function SmartComposeEditor({
  value,
  onChange,
  placeholder,
  rows = 5,
  className = '',
}: SmartComposeEditorProps) {
  const { user } = useAuth()
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const backdropRef = useRef<HTMLDivElement | null>(null)

  const [activeGhost, setActiveGhost] = useState<ActiveGhost | null>(null)
  const [suggestions, setSuggestions] = useState<WritingSuggestion[]>([])
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [assistantEnabled, setAssistantEnabled] = useState(true)
  const [providerInfo, setProviderInfo] = useState<string>('')
  const [showSuggestionsDrawer, setShowSuggestionsDrawer] = useState(false)

  // Sync scroll between textarea and backdrop
  const handleScroll = () => {
    if (textareaRef.current && backdropRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop
      backdropRef.current.scrollLeft = textareaRef.current.scrollLeft
    }
  }

  // Fetch writing suggestions with debounce
  const analyzeText = useCallback(
    async (text: string, cursorPos: number) => {
      if (!assistantEnabled || !text.trim()) {
        setActiveGhost(null)
        setSuggestions([])
        setIsAnalyzing(false)
        return
      }

      setIsAnalyzing(true)
      try {
        const res = await fetchWithAuth(
          '/api/writing-assistant',
          {
            method: 'POST',
            body: JSON.stringify({
              text,
              cursorPosition: cursorPos,
            }),
          },
          user
        )

        if (res.ok && res.data) {
          if (res.data.provider) setProviderInfo(res.data.provider)
          setSuggestions(Array.isArray(res.data.suggestions) ? res.data.suggestions : [])
          setActiveGhost(res.data.activeGhost || null)
        } else {
          setActiveGhost(null)
          setSuggestions([])
        }
      } catch {
        // Graceful error handling - never break the user's typing experience
        setActiveGhost(null)
      } finally {
        setIsAnalyzing(false)
      }
    },
    [assistantEnabled, user]
  )

  // Debounced trigger on text change
  useEffect(() => {
    if (!assistantEnabled || !value.trim()) {
      setActiveGhost(null)
      setSuggestions([])
      return
    }

    const cursorPos = textareaRef.current ? textareaRef.current.selectionEnd : value.length
    const timer = setTimeout(() => {
      analyzeText(value, cursorPos)
    }, 450)

    return () => clearTimeout(timer)
  }, [value, assistantEnabled, analyzeText])

  // Accept the active ghost suggestion
  const acceptActiveGhost = useCallback(() => {
    if (!activeGhost) return

    let newValue = value
    const insertAt = activeGhost.insertAt ?? value.length
    const replaceLen = activeGhost.replaceLength || 0

    if (replaceLen > 0) {
      // Replace target word (e.g. grammar / spelling fix)
      newValue =
        value.slice(0, insertAt) +
        activeGhost.ghostText +
        value.slice(insertAt + replaceLen)
    } else {
      // Inline continuation at cursor
      newValue =
        value.slice(0, insertAt) +
        activeGhost.ghostText +
        value.slice(insertAt)
    }

    onChange(newValue)
    setActiveGhost(null)

    // Position cursor at the end of the accepted suggestion
    const nextCursorPos = insertAt + activeGhost.ghostText.length
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus()
        textareaRef.current.setSelectionRange(nextCursorPos, nextCursorPos)
      }
    }, 0)
  }, [activeGhost, value, onChange])

  // Apply a specific suggestion from list
  const applySuggestion = useCallback(
    (s: WritingSuggestion) => {
      const newValue =
        value.slice(0, s.offset) +
        s.replacement +
        value.slice(s.offset + s.length)
      onChange(newValue)
      setSuggestions((prev) => prev.filter((item) => item.id !== s.id))
      if (activeGhost && activeGhost.insertAt === s.offset) {
        setActiveGhost(null)
      }

      const nextCursorPos = s.offset + s.replacement.length
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus()
          textareaRef.current.setSelectionRange(nextCursorPos, nextCursorPos)
        }
      }, 0)
    },
    [value, onChange, activeGhost]
  )

  // Handle Tab and other keystrokes
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      if (activeGhost) {
        // Active suggestion: Tab accepts it!
        e.preventDefault()
        acceptActiveGhost()
        return
      }
      // NO suggestion is active: DO NOT preventDefault!
      // Browser retains normal tab navigation behavior.
      return
    }

    if (e.key === 'Escape') {
      if (activeGhost) {
        e.preventDefault()
        setActiveGhost(null)
        return
      }
    }

    // Typing any character dismisses active ghost immediately if user types something different
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (activeGhost) {
        // If the user types the exact first character of the ghost text, advance it
        const firstChar = activeGhost.ghostText.charAt(0)
        if (e.key === firstChar) {
          // User typed the next character
          const remaining = activeGhost.ghostText.slice(1)
          if (remaining.length > 0) {
            setActiveGhost({
              ...activeGhost,
              ghostText: remaining,
              insertAt: activeGhost.insertAt + 1,
            })
            return
          }
        }
        // Otherwise dismiss
        setActiveGhost(null)
      }
    }
  }

  // Ghost text display breakdown
  // Ghost text will appear right after the insert position
  const ghostPrefix = activeGhost ? value.slice(0, activeGhost.insertAt) : value
  const ghostSuffix = activeGhost
    ? value.slice(activeGhost.insertAt + (activeGhost.replaceLength || 0))
    : ''

  const typeColorMap = {
    grammar: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    spelling: 'bg-amber-50 text-amber-800 border-amber-200',
    clarity: 'bg-blue-50 text-blue-800 border-blue-200',
    phrase: 'bg-purple-50 text-purple-800 border-purple-200',
  }

  return (
    <div className="w-full space-y-2">
      {/* Editor Container with Ghost Text Mirror */}
      <div className="relative rounded-lg border border-[#dbe9df] bg-[#fdfefe] transition focus-within:border-[#164b38] focus-within:ring-1 focus-within:ring-[#164b38]/20 focus-within:bg-white">
        {/* Layer 1: Ghost Text Mirror Backdrop */}
        {assistantEnabled && activeGhost && (
          <div
            ref={backdropRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden px-3.5 py-2.5 font-sans text-sm leading-relaxed whitespace-pre-wrap break-words select-none text-transparent"
          >
            <span>{ghostPrefix}</span>
            <span className="text-[#8e9f96] bg-[#e8f6eb]/40 rounded-xs">
              {activeGhost.ghostText}
            </span>
            <span>{ghostSuffix}</span>
          </div>
        )}

        {/* Layer 2: Main Textarea */}
        <textarea
          ref={textareaRef}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onScroll={handleScroll}
          onSelect={() => {
            if (textareaRef.current) {
              const pos = textareaRef.current.selectionEnd
              analyzeText(value, pos)
            }
          }}
          placeholder={placeholder}
          className={`relative z-10 w-full bg-transparent px-3.5 py-2.5 font-sans text-sm leading-relaxed text-[#12332a] placeholder:text-[#829c91] outline-none resize-y ${className}`}
        />

        {/* Inline Floating Active Suggestion Pill */}
        {assistantEnabled && activeGhost && (
          <div className="absolute right-3 bottom-2.5 z-20 flex items-center gap-1.5 rounded-lg border border-[#c4e6ce] bg-white/95 px-2.5 py-1 text-xs shadow-xs backdrop-blur-xs animate-in fade-in duration-150">
            <span className="flex size-1.5 rounded-full bg-[#2e7d5b] animate-ping" />
            <span className="text-[11px] font-medium text-[#164b38] max-w-[220px] truncate">
              {activeGhost.explanation}
            </span>
            <button
              type="button"
              onClick={acceptActiveGhost}
              className="ml-1 flex items-center gap-1 rounded bg-[#164b38] px-1.5 py-0.5 text-[10px] font-semibold text-white transition hover:bg-[#1f5e47]"
              title="Accept suggestion (Tab)"
            >
              <span>Accept</span>
              <kbd className="font-mono text-[9px] bg-white/20 px-1 rounded">Tab ⇥</kbd>
            </button>
            <button
              type="button"
              onClick={() => setActiveGhost(null)}
              className="rounded p-0.5 text-[#829c91] hover:text-[#164b38]"
              title="Dismiss (Esc)"
              aria-label="Dismiss suggestion"
            >
              <X className="size-3" />
            </button>
          </div>
        )}
      </div>

      {/* Assistant Toolbar & Suggestions Panel */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#708a7f]">
        {/* Left: Status / Info */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAssistantEnabled(!assistantEnabled)}
            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
              assistantEnabled
                ? 'bg-[#e8f6eb] text-[#164b38] hover:bg-[#d8eedd]'
                : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
            }`}
            title={assistantEnabled ? 'Smart Compose is active' : 'Click to enable Smart Compose'}
          >
            <Sparkles className={`size-3 ${assistantEnabled ? 'text-[#2e7d5b]' : 'text-gray-400'}`} />
            <span>{assistantEnabled ? 'Smart Compose' : 'Smart Compose Off'}</span>
          </button>

          {assistantEnabled && (
            <>
              {isAnalyzing ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#2e7d5b]">
                  <RefreshCw className="size-3 animate-spin" />
                  <span>Checking writing…</span>
                </span>
              ) : suggestions.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setShowSuggestionsDrawer(!showSuggestionsDrawer)}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200 hover:bg-amber-100 transition"
                >
                  <AlertCircle className="size-3 text-amber-600" />
                  <span>
                    {suggestions.length} {suggestions.length === 1 ? 'suggestion' : 'suggestions'}
                  </span>
                </button>
              ) : (
                <span className="text-[11px] text-[#829c91]">
                  Press <kbd className="font-mono bg-[#edf3ee] px-1 py-0.2 rounded text-[10px] text-[#285841]">Tab</kbd> to accept suggestions
                </span>
              )}
            </>
          )}
        </div>

        {/* Right: Character Count */}
        <div className="text-[11px] text-[#829c91]">
          {value.length} characters
        </div>
      </div>

      {/* Expanded Suggestions List (Grammar, Spelling, Clearer Wording) */}
      {assistantEnabled && (showSuggestionsDrawer || (suggestions.length > 0 && !activeGhost)) && suggestions.length > 0 && (
        <div className="rounded-xl border border-[#dbe9df] bg-[#f8faf8] p-3 space-y-2 animate-in fade-in duration-150">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
            <div className="flex items-center gap-1.5">
              <Wand2 className="size-3 text-[#2e7d5b]" />
              <span>Writing Improvements Available ({suggestions.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setShowSuggestionsDrawer(false)}
              className="text-[#829c91] hover:text-[#164b38]"
              aria-label="Hide suggestions"
            >
              <X className="size-3" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pt-1">
            {suggestions.map((s) => (
              <div
                key={s.id}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs shadow-2xs transition hover:shadow-xs ${
                  typeColorMap[s.type] || 'bg-white text-gray-800 border-gray-200'
                }`}
              >
                <div className="flex flex-col text-left">
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-75">
                    {s.type}
                  </span>
                  <span className="text-xs">
                    <span className="line-through opacity-70 mr-1">{s.original}</span>
                    <span className="font-bold">→ {s.replacement}</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => applySuggestion(s)}
                  className="ml-1.5 flex size-5 items-center justify-center rounded-md bg-white/80 hover:bg-white text-emerald-800 shadow-2xs transition hover:scale-105"
                  title={`Apply "${s.replacement}"`}
                  aria-label={`Apply replacement "${s.replacement}"`}
                >
                  <Check className="size-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
