'use client'

import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import Placeholder from '@tiptap/extension-placeholder'
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Link as LinkIcon,
  Unlink,
  RemoveFormatting,
  Undo2,
  Redo2,
  Sparkles,
  Wand2,
  ChevronDown,
  Check,
  AlertCircle,
  X,
  RotateCcw,
  Tag,
  Zap,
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
  htmlValue?: string
  onChange: (plainText: string, htmlContent?: string) => void
  placeholder?: string
  rows?: number
  className?: string
}

export function SmartComposeEditor({
  value,
  htmlValue,
  onChange,
  placeholder = 'Write your outreach message...',
  rows = 8,
  className = '',
}: SmartComposeEditorProps) {
  const { user } = useAuth()
  const [activeGhost, setActiveGhost] = useState<ActiveGhost | null>(null)
  const [suggestions, setSuggestions] = useState<WritingSuggestion[]>([])
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [assistantEnabled, setAssistantEnabled] = useState(true)
  const [providerInfo, setProviderInfo] = useState<string>('AI Writing Engine')
  const [showSuggestionsDrawer, setShowSuggestionsDrawer] = useState(false)
  const [showToneMenu, setShowToneMenu] = useState(false)
  const [isRephrasing, setIsRephrasing] = useState(false)
  const [lastUndoValue, setLastUndoValue] = useState<string | null>(null)
  const [linkInputOpen, setLinkInputOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')

  // Initialize Tiptap editor
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        bulletList: {
          HTMLAttributes: { class: 'list-disc pl-5 my-1.5 space-y-0.5' },
        },
        orderedList: {
          HTMLAttributes: { class: 'list-decimal pl-5 my-1.5 space-y-0.5' },
        },
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          class: 'text-[#164b38] underline font-medium cursor-pointer',
        },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Placeholder.configure({
        placeholder,
        emptyEditorClass:
          'before:content-[attr(data-placeholder)] before:text-[#829c91] before:float-left before:pointer-events-none before:h-0',
      }),
    ],
    content: htmlValue || (value ? `<p>${value.replace(/\n/g, '<br/>')}</p>` : ''),
    editorProps: {
      attributes: {
        class:
          'prose prose-sm max-w-none focus:outline-none min-h-[180px] p-4 text-sm text-[#12332a] leading-relaxed',
      },
      handleKeyDown: (_view, event) => {
        if (event.key === 'Tab') {
          if (activeGhost) {
            event.preventDefault()
            acceptActiveGhost()
            return true
          }
          // Do not prevent default if no ghost suggestion is active
          return false
        }
        if (event.key === 'Escape' && activeGhost) {
          event.preventDefault()
          setActiveGhost(null)
          return true
        }
        return false
      },
    },
    onUpdate: ({ editor }) => {
      const plainText = editor.getText()
      const htmlContent = editor.getHTML()
      onChange(plainText, htmlContent)
    },
  })

  // Synchronize external value changes if editor content is empty or reset
  useEffect(() => {
    if (editor && !editor.isFocused) {
      const currentText = editor.getText()
      if (value !== currentText && (!currentText || !value)) {
        editor.commands.setContent(
          htmlValue || (value ? `<p>${value.replace(/\n/g, '<br/>')}</p>` : '')
        )
      }
    }
  }, [value, htmlValue, editor])

  // AI analysis of text content
  const analyzeText = useCallback(
    async (text: string) => {
      if (!assistantEnabled || !text.trim() || !user) {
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
              cursorPosition: text.length,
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
        setActiveGhost(null)
      } finally {
        setIsAnalyzing(false)
      }
    },
    [assistantEnabled, user]
  )

  // Debounced analysis on editor text changes
  useEffect(() => {
    if (!editor || !assistantEnabled || !value.trim()) {
      setActiveGhost(null)
      setSuggestions([])
      return
    }

    const timer = setTimeout(() => {
      analyzeText(editor.getText())
    }, 450)

    return () => clearTimeout(timer)
  }, [value, editor, assistantEnabled, analyzeText])

  // Accept active ghost suggestion
  const acceptActiveGhost = useCallback(() => {
    if (!editor || !activeGhost) return

    const { ghostText, insertAt, replaceLength } = activeGhost
    const text = editor.getText()

    let newText = text
    if (replaceLength && replaceLength > 0) {
      newText = text.slice(0, insertAt) + ghostText + text.slice(insertAt + replaceLength)
    } else {
      newText = text.slice(0, insertAt) + ghostText + text.slice(insertAt)
    }

    editor.commands.setContent(`<p>${newText.replace(/\n/g, '<br/>')}</p>`)
    const updatedHtml = editor.getHTML()
    onChange(newText, updatedHtml)
    setActiveGhost(null)
  }, [editor, activeGhost, onChange])

  // Apply a specific grammar/spelling suggestion
  const applySuggestion = useCallback(
    (s: WritingSuggestion) => {
      if (!editor) return
      const text = editor.getText()
      const newText = text.slice(0, s.offset) + s.replacement + text.slice(s.offset + s.length)

      editor.commands.setContent(`<p>${newText.replace(/\n/g, '<br/>')}</p>`)
      const updatedHtml = editor.getHTML()
      onChange(newText, updatedHtml)
      setSuggestions((prev) => prev.filter((item) => item.id !== s.id))
      if (activeGhost && activeGhost.insertAt === s.offset) {
        setActiveGhost(null)
      }
    },
    [editor, activeGhost, onChange]
  )

  // AI Rephrase
  const handleRephrase = async (tone: 'professional' | 'concise' | 'friendly') => {
    if (!editor || isRephrasing) return
    const currentText = editor.getText()
    if (!currentText.trim()) return

    setShowToneMenu(false)
    setIsRephrasing(true)
    setLastUndoValue(currentText)

    try {
      const res = await fetchWithAuth(
        '/api/writing-assistant/rephrase',
        {
          method: 'POST',
          body: JSON.stringify({ text: currentText, tone }),
        },
        user
      )

      if (res.ok && res.data?.rephrased) {
        const rephrased = res.data.rephrased
        editor.commands.setContent(`<p>${rephrased.replace(/\n/g, '<br/>')}</p>`)
        onChange(rephrased, editor.getHTML())
        if (res.data.provider) setProviderInfo(res.data.provider)
      }
    } catch {
      // Ignore
    } finally {
      setIsRephrasing(false)
    }
  }

  // Insert variable token into editor
  const insertVariable = (token: string) => {
    if (!editor) return
    editor.chain().focus().insertContent(`{{${token}}}`).run()
  }

  // Handle Link addition
  const handleAddLink = () => {
    if (!editor) return
    if (!linkUrl) {
      editor.chain().focus().unsetLink().run()
      setLinkInputOpen(false)
      return
    }
    const cleanUrl = linkUrl.startsWith('http') ? linkUrl : `https://${linkUrl}`
    editor.chain().focus().setLink({ href: cleanUrl }).run()
    setLinkInputOpen(false)
    setLinkUrl('')
  }

  if (!editor) return null

  return (
    <div className={`flex flex-col rounded-xl border border-[#dbe9df] bg-white shadow-2xs overflow-hidden ${className}`}>
      {/* ─── Rich Formatting Toolbar ────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-[#edf3ee] bg-[#f8faf8] px-2.5 py-1.5">
        {/* Left Toolbar Controls: Undo, Redo, Formatting, Alignment, Lists, Links */}
        <div className="flex flex-wrap items-center gap-0.5">
          {/* History Controls */}
          <button
            type="button"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            className="flex size-7 items-center justify-center rounded text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38] disabled:opacity-35 transition"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            className="flex size-7 items-center justify-center rounded text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38] disabled:opacity-35 transition"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="size-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-[#dbe9df]" />

          {/* Inline Marks: Bold, Italic, Underline, Strike */}
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBold().run()}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive('bold')
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Bold (Ctrl+B)"
          >
            <Bold className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive('italic')
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Italic (Ctrl+I)"
          >
            <Italic className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive('underline')
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Underline (Ctrl+U)"
          >
            <UnderlineIcon className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleStrike().run()}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive('strike')
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Strikethrough"
          >
            <Strikethrough className="size-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-[#dbe9df]" />

          {/* Alignment */}
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive({ textAlign: 'left' })
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Align Left"
          >
            <AlignLeft className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive({ textAlign: 'center' })
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Align Center"
          >
            <AlignCenter className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive({ textAlign: 'right' })
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Align Right"
          >
            <AlignRight className="size-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-[#dbe9df]" />

          {/* Lists */}
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive('bulletList')
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Bulleted List"
          >
            <List className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive('orderedList')
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Numbered List"
          >
            <ListOrdered className="size-3.5" />
          </button>

          <div className="mx-1 h-4 w-px bg-[#dbe9df]" />

          {/* Link button */}
          <button
            type="button"
            onClick={() => {
              const previousUrl = editor.getAttributes('link').href || ''
              setLinkUrl(previousUrl)
              setLinkInputOpen((prev) => !prev)
            }}
            className={`flex size-7 items-center justify-center rounded transition ${
              editor.isActive('link')
                ? 'bg-[#164b38] text-white'
                : 'text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38]'
            }`}
            title="Insert Link"
          >
            <LinkIcon className="size-3.5" />
          </button>

          {/* Clear Formatting */}
          <button
            type="button"
            onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
            className="flex size-7 items-center justify-center rounded text-[#5c7a6e] hover:bg-[#ebf3ed] hover:text-[#164b38] transition"
            title="Clear Formatting"
          >
            <RemoveFormatting className="size-3.5" />
          </button>
        </div>

        {/* Right Toolbar Controls: Personalization Tags & Smart Compose Actions */}
        <div className="flex items-center gap-1.5">
          {/* Personalization variable chips */}
          <div className="hidden sm:flex items-center gap-1">
            <button
              type="button"
              onClick={() => insertVariable('first_name')}
              className="inline-flex items-center gap-0.5 rounded border border-[#dbe9df] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#164b38] hover:bg-[#edf3ee] transition"
              title="Insert recipient first name variable"
            >
              <Tag className="size-2.5" />
              <span>Name</span>
            </button>
            <button
              type="button"
              onClick={() => insertVariable('company')}
              className="inline-flex items-center gap-0.5 rounded border border-[#dbe9df] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#164b38] hover:bg-[#edf3ee] transition"
              title="Insert recipient company variable"
            >
              <Tag className="size-2.5" />
              <span>Company</span>
            </button>
          </div>

          <div className="h-4 w-px bg-[#dbe9df] hidden sm:block" />

          {/* AI Tone Rephrase Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowToneMenu((prev) => !prev)}
              disabled={isRephrasing}
              className="inline-flex items-center gap-1 rounded-md border border-[#c4e6ce] bg-[#e8f6eb] px-2 py-1 text-xs font-semibold text-[#164b38] hover:bg-[#d8eedf] transition disabled:opacity-50"
              title="Rephrase with AI"
            >
              <Wand2 className={`size-3.5 ${isRephrasing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">AI Tone</span>
              <ChevronDown className="size-3" />
            </button>

            {showToneMenu && (
              <div className="absolute right-0 top-full mt-1 z-30 w-44 rounded-xl border border-[#dbe9df] bg-white p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-100">
                <div className="px-2 py-1 text-[10px] font-semibold uppercase text-[#708a7f]">
                  Rephrase Tone
                </div>
                {(['professional', 'friendly', 'concise'] as const).map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => handleRephrase(tone)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-[#12332a] hover:bg-[#f4f8f5] hover:text-[#164b38] capitalize transition"
                  >
                    <span>{tone}</span>
                    <Sparkles className="size-3 text-[#164b38]" />
                  </button>
                ))}
                {lastUndoValue && (
                  <button
                    type="button"
                    onClick={() => {
                      editor.commands.setContent(`<p>${lastUndoValue.replace(/\n/g, '<br/>')}</p>`)
                      onChange(lastUndoValue, editor.getHTML())
                      setLastUndoValue(null)
                      setShowToneMenu(false)
                    }}
                    className="flex w-full items-center gap-1 border-t border-[#edf3ee] mt-1 pt-1.5 px-2.5 py-1 text-[11px] text-[#708a7f] hover:text-[#12332a]"
                  >
                    <RotateCcw className="size-3" />
                    <span>Revert to original</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Optional Link Input Popover */}
      {linkInputOpen && (
        <div className="flex items-center gap-2 border-b border-[#edf3ee] bg-[#fbfdfb] px-3 py-2 animate-in fade-in duration-100">
          <LinkIcon className="size-3.5 text-[#164b38]" />
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleAddLink()
              }
            }}
            placeholder="Paste or type destination URL (e.g. https://example.com)..."
            className="flex-1 rounded border border-[#dbe9df] bg-white px-2.5 py-1 text-xs text-[#12332a] outline-none focus:border-[#164b38]"
          />
          <button
            type="button"
            onClick={handleAddLink}
            className="rounded bg-[#164b38] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#1f5e47]"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={() => setLinkInputOpen(false)}
            className="text-[#708a7f] hover:text-[#164b38]"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* ─── Tiptap Editor Content Area ───────────────────────────────────── */}
      <div className="relative min-h-[200px] cursor-text" onClick={() => editor.commands.focus()}>
        <EditorContent editor={editor} />
      </div>

      {/* ─── Inline Smart Compose Ghost Suggestion Banner ─────────────────── */}
      {activeGhost && (
        <div className="flex items-center justify-between border-t border-[#c4e6ce] bg-[#e8f6eb] px-3 py-2 text-xs text-[#164b38] animate-in fade-in duration-150">
          <div className="flex items-center gap-2">
            <Zap className="size-3.5 text-[#164b38] shrink-0" />
            <span className="font-semibold text-[11px] uppercase tracking-wide">
              Smart Compose:
            </span>
            <span className="font-medium italic text-[#12332a]">
              &ldquo;{activeGhost.ghostText}&rdquo;
            </span>
            <span className="text-[11px] text-[#5c7a6e] hidden sm:inline">
              ({activeGhost.explanation})
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={acceptActiveGhost}
              className="inline-flex items-center gap-1 rounded bg-[#164b38] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#1f5e47] transition shadow-2xs"
            >
              <span>Accept</span>
              <kbd className="rounded bg-[#0d3325] px-1 text-[9px] uppercase font-mono">Tab</kbd>
            </button>
            <button
              type="button"
              onClick={() => setActiveGhost(null)}
              className="text-[#5c7a6e] hover:text-[#12332a] p-0.5"
              title="Dismiss suggestion"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* ─── Bottom Status Bar ────────────────────────────────────────────── */}
      <div className="flex items-center justify-between border-t border-[#edf3ee] bg-[#f8faf8] px-3 py-1.5 text-[11px] text-[#708a7f]">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1">
            <span className={`size-1.5 rounded-full ${assistantEnabled ? 'bg-emerald-500' : 'bg-gray-400'}`} />
            {isAnalyzing ? (
              <span className="text-[#164b38]">Analyzing text...</span>
            ) : (
              <span>{providerInfo}</span>
            )}
          </span>

          {suggestions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSuggestionsDrawer((prev) => !prev)}
              className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline"
            >
              <AlertCircle className="size-3 text-amber-500" />
              <span>{suggestions.length} suggestion{suggestions.length > 1 ? 's' : ''} available</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <span>{editor.getText().length} chars · {editor.getText().trim() ? editor.getText().trim().split(/\s+/).length : 0} words</span>
          <button
            type="button"
            onClick={() => setAssistantEnabled((prev) => !prev)}
            className={`font-semibold transition ${assistantEnabled ? 'text-[#164b38]' : 'text-gray-400 hover:text-gray-600'}`}
          >
            {assistantEnabled ? 'Assistant On' : 'Assistant Paused'}
          </button>
        </div>
      </div>

      {/* ─── Drawer: Suggestions List ─────────────────────────────────────── */}
      {showSuggestionsDrawer && suggestions.length > 0 && (
        <div className="border-t border-[#dbe9df] bg-[#fbfdfb] p-3 space-y-2 max-h-48 overflow-y-auto animate-in slide-in-from-bottom-2 duration-150">
          <div className="flex items-center justify-between text-xs font-semibold text-[#12332a]">
            <span>Writing Recommendations</span>
            <button
              type="button"
              onClick={() => setShowSuggestionsDrawer(false)}
              className="text-[#708a7f] hover:text-[#12332a]"
            >
              <X className="size-3.5" />
            </button>
          </div>

          <div className="space-y-1.5">
            {suggestions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-[#e2ebe5] bg-white p-2 text-xs hover:border-[#164b38] transition"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="line-through text-red-500">{s.original}</span>
                    <span className="text-[#829c91]">&rarr;</span>
                    <span className="font-semibold text-emerald-700">{s.replacement}</span>
                  </div>
                  <p className="text-[11px] text-[#708a7f] mt-0.5">{s.message}</p>
                </div>

                <button
                  type="button"
                  onClick={() => applySuggestion(s)}
                  className="inline-flex items-center gap-1 rounded bg-[#164b38] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#1f5e47] shrink-0"
                >
                  <Check className="size-3" />
                  <span>Apply</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
