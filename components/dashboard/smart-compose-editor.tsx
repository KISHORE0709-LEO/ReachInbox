'use client'

import React, { useState, useRef, useEffect, useCallback } from 'react'
import {
  Sparkles,
  Check,
  X,
  Wand2,
  AlertCircle,
  RefreshCw,
  Zap,
  ArrowRight,
  ChevronDown,
  RotateCcw,
} from 'lucide-react'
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
  const [providerInfo, setProviderInfo] = useState<string>('Groq AI + Gemini + LanguageTool')
  const [showSuggestionsDrawer, setShowSuggestionsDrawer] = useState(false)

  // AI Rephrase state
  const [isRephrasing, setIsRephrasing] = useState(false)
  const [showToneMenu, setShowToneMenu] = useState(false)
  const [lastUndoValue, setLastUndoValue] = useState<string | null>(null)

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
    }, 400)

    return () => clearTimeout(timer)
  }, [value, assistantEnabled, analyzeText])

  // Accept the active ghost suggestion
  const acceptActiveGhost = useCallback(() => {
    if (!activeGhost) return

    let newValue = value
    const insertAt = activeGhost.insertAt ?? value.length
    const replaceLen = activeGhost.replaceLength || 0

    if (replaceLen > 0) {
      newValue =
        value.slice(0, insertAt) +
        activeGhost.ghostText +
        value.slice(insertAt + replaceLen)
    } else {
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

  // AI Rephrase action
  const handleRephrase = async (tone: 'professional' | 'concise' | 'friendly') => {
    if (!value.trim() || isRephrasing) return
    setShowToneMenu(false)
    setIsRephrasing(true)
    setLastUndoValue(value)

    try {
      const res = await fetchWithAuth(
        '/api/writing-assistant/rephrase',
        {
          method: 'POST',
          body: JSON.stringify({ text: value, tone }),
        },
        user
      )

      if (res.ok && res.data?.rephrased) {
        onChange(res.data.rephrased)
        if (res.data.provider) setProviderInfo(res.data.provider)
      }
    } catch {
      // Revert if error
    } finally {
      setIsRephrasing(false)
    }
  }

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
        const firstChar = activeGhost.ghostText.charAt(0)
        if (e.key === firstChar) {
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
        setActiveGhost(null)
      }
    }
  }

  // Ghost text breakdown
  const ghostPrefix = activeGhost ? value.slice(0, activeGhost.insertAt) : value
  const ghostSuffix = activeGhost
    ? value.slice(activeGhost.insertAt + (activeGhost.replaceLength || 0))
    : ''

  const typeColorMap = {
    grammar: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    spelling: 'bg-amber-50 text-amber-800 border-amber-200',
    clarity: 'bg-sky-50 text-sky-800 border-sky-200',
    phrase: 'bg-purple-50 text-purple-800 border-purple-200',
  }

  return (
    <div className="w-full space-y-2.5">
      {/* Top AI Action Ribbon */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <span className="flex size-5 items-center justify-center rounded-md bg-[#e8f6eb] text-[#164b38]">
            <Sparkles className="size-3 text-[#2e7d5b]" />
          </span>
          <span className="text-xs font-semibold text-[#164b38]">Smart Compose</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200/80">
            <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {providerInfo || 'AI & Grammar Engine'}
          </span>
        </div>

        {/* AI Quick Polish Dropdown */}
        <div className="relative">
          <div className="flex items-center gap-1">
            {lastUndoValue && (
              <button
                type="button"
                onClick={() => {
                  onChange(lastUndoValue)
                  setLastUndoValue(null)
                }}
                className="flex items-center gap-1 rounded-lg border border-[#dbe9df] bg-white px-2 py-1 text-[11px] font-medium text-[#476356] hover:bg-[#edf7f1] transition shadow-2xs"
                title="Undo AI changes"
              >
                <RotateCcw className="size-3" />
                <span>Undo</span>
              </button>
            )}

            <button
              type="button"
              disabled={isRephrasing || !value.trim()}
              onClick={() => setShowToneMenu(!showToneMenu)}
              className="flex items-center gap-1.5 rounded-lg border border-[#c4e6ce] bg-gradient-to-r from-[#e8f6eb] to-[#f0fbf4] px-2.5 py-1 text-[11px] font-semibold text-[#164b38] hover:border-[#164b38]/40 hover:shadow-2xs transition disabled:opacity-50"
            >
              {isRephrasing ? (
                <RefreshCw className="size-3 animate-spin text-[#164b38]" />
              ) : (
                <Wand2 className="size-3 text-[#2e7d5b]" />
              )}
              <span>{isRephrasing ? 'Polishing…' : 'Polish with AI'}</span>
              <ChevronDown className="size-3 text-[#708a7f]" />
            </button>
          </div>

          {showToneMenu && (
            <div className="absolute right-0 top-full mt-1 z-30 w-48 overflow-hidden rounded-xl border border-[#dbe9df] bg-white p-1 shadow-lg animate-in fade-in zoom-in-95 duration-100">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#708a7f]">
                Choose Writing Style
              </div>
              <button
                type="button"
                onClick={() => handleRephrase('professional')}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-[#12332a] hover:bg-[#e8f6eb] hover:text-[#164b38] transition text-left"
              >
                <span className="font-medium">👔 Professional</span>
                <span className="text-[10px] text-[#708a7f]">Executive</span>
              </button>
              <button
                type="button"
                onClick={() => handleRephrase('concise')}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-[#12332a] hover:bg-[#e8f6eb] hover:text-[#164b38] transition text-left"
              >
                <span className="font-medium">⚡ Concise</span>
                <span className="text-[10px] text-[#708a7f]">Punchy</span>
              </button>
              <button
                type="button"
                onClick={() => handleRephrase('friendly')}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-[#12332a] hover:bg-[#e8f6eb] hover:text-[#164b38] transition text-left"
              >
                <span className="font-medium">😊 Friendly</span>
                <span className="text-[10px] text-[#708a7f]">Warm</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Editor Container with Ghost Text Mirror Backdrop */}
      <div className="relative rounded-xl border border-[#dbe9df] bg-[#fdfefe] transition-all focus-within:border-[#164b38] focus-within:ring-2 focus-within:ring-[#164b38]/15 focus-within:bg-white shadow-2xs">
        {/* Layer 1: Ghost Text Mirror Backdrop */}
        {assistantEnabled && activeGhost && (
          <div
            ref={backdropRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden px-3.5 py-3 font-sans text-sm leading-relaxed whitespace-pre-wrap break-words select-none text-transparent"
          >
            <span>{ghostPrefix}</span>
            <span className="text-[#84998e] bg-[#e8f6eb]/50 rounded-xs px-0.5">
              {activeGhost.ghostText}
            </span>
            <span>{ghostSuffix}</span>
          </div>
        )}

        {/* Layer 2: Main Interactive Textarea */}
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
          className={`relative z-10 w-full bg-transparent px-3.5 py-3 font-sans text-sm leading-relaxed text-[#12332a] placeholder:text-[#829c91] outline-none resize-y ${className}`}
        />

        {/* Floating Active Suggestion Pill with Tab Action */}
        {assistantEnabled && activeGhost && (
          <div className="absolute right-3 bottom-3 z-20 flex items-center gap-1.5 rounded-lg border border-[#c4e6ce] bg-white/95 px-3 py-1.5 text-xs shadow-md backdrop-blur-sm animate-in fade-in zoom-in-95 duration-150">
            <span className="flex size-2 rounded-full bg-[#2e7d5b] animate-ping" />
            <span className="text-[11px] font-semibold text-[#164b38] max-w-[240px] truncate">
              {activeGhost.explanation}
            </span>
            <button
              type="button"
              onClick={acceptActiveGhost}
              className="ml-1 flex items-center gap-1 rounded-md bg-[#164b38] px-2 py-0.5 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-[#1f5e47] active:scale-95"
              title="Accept suggestion (Tab)"
            >
              <span>Accept</span>
              <kbd className="font-mono text-[9px] bg-white/20 px-1 py-0.2 rounded">Tab ⇥</kbd>
            </button>
            <button
              type="button"
              onClick={() => setActiveGhost(null)}
              className="rounded p-0.5 text-[#829c91] hover:text-[#164b38]"
              title="Dismiss (Esc)"
              aria-label="Dismiss suggestion"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Assistant Status Toolbar & Real-Time Stats */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-[#708a7f]">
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
            <Zap className={`size-3 ${assistantEnabled ? 'text-[#2e7d5b]' : 'text-gray-400'}`} />
            <span>{assistantEnabled ? 'Inline Suggestions On' : 'Suggestions Off'}</span>
          </button>

          {assistantEnabled && (
            <>
              {isAnalyzing ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-[#2e7d5b]">
                  <RefreshCw className="size-3 animate-spin" />
                  <span>Analyzing writing…</span>
                </span>
              ) : suggestions.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setShowSuggestionsDrawer(!showSuggestionsDrawer)}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200 hover:bg-amber-100 transition shadow-2xs"
                >
                  <AlertCircle className="size-3 text-amber-600" />
                  <span>
                    {suggestions.length} {suggestions.length === 1 ? 'suggestion' : 'suggestions'}
                  </span>
                </button>
              ) : (
                <span className="text-[11px] text-[#829c91]">
                  Press <kbd className="font-mono bg-[#edf3ee] px-1 py-0.2 rounded text-[10px] text-[#285841]">Tab</kbd> to accept · <kbd className="font-mono bg-[#edf3ee] px-1 py-0.2 rounded text-[10px] text-[#285841]">Esc</kbd> to dismiss
                </span>
              )}
            </>
          )}
        </div>

        <div className="text-[11px] text-[#829c91]">
          {value.length} characters
        </div>
      </div>

      {/* Expanded Suggestions List (Grammar, Spelling, Clearer Wording) */}
      {assistantEnabled && (showSuggestionsDrawer || (suggestions.length > 0 && !activeGhost)) && suggestions.length > 0 && (
        <div className="rounded-xl border border-[#dbe9df] bg-gradient-to-br from-[#f8faf8] to-[#f4f8f5] p-3.5 space-y-2.5 animate-in fade-in duration-150 shadow-2xs">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#708a7f]">
            <div className="flex items-center gap-1.5 text-[#164b38]">
              <Wand2 className="size-3.5 text-[#2e7d5b]" />
              <span>Writing Improvements Detected ({suggestions.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setShowSuggestionsDrawer(false)}
              className="text-[#829c91] hover:text-[#164b38]"
              aria-label="Hide suggestions"
            >
              <X className="size-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pt-0.5">
            {suggestions.map((s) => (
              <div
                key={s.id}
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs shadow-2xs transition hover:shadow-xs ${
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
                  className="ml-1 flex size-5.5 items-center justify-center rounded-md bg-white/90 hover:bg-white text-emerald-800 shadow-2xs transition hover:scale-105 active:scale-95"
                  title={`Apply "${s.replacement}"`}
                  aria-label={`Apply replacement "${s.replacement}"`}
                >
                  <Check className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
