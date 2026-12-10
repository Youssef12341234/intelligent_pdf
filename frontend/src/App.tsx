import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'

const API_URL = import.meta.env.VITE_API_URL || ''

type PdfDocument = {
  id: string
  filename: string
  page_count: number
  status: 'ready' | 'needs_ocr' | string
  created_at: string
}

type Account = { id: string; email: string; name: string }
type Workspace = { id: string; name: string; role: 'owner' | 'editor' | 'reader'; is_personal?: boolean }

type PdfPage = {
  filename: string
  page_number: number
  text: string
}

type Citation = {
  id: string
  document_id: string
  filename: string
  page_number: number
  excerpt: string
}

type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: Citation[]
  similarity?: number
  created_at?: string
}

type ConversationSummary = {
  id: string
  title: string
  created_at: string
  updated_at: string
  message_count: number
}

type StatisticsMessage = {
  id: string
  question: string
  answer: string
  sources: Citation[]
  similarity: number
  created_at: string
  conversation_title: string
  conversation_id: string
  quality: {
    citation_validity_pct?: number | null
    citation_coverage_pct?: number | null
    citation_relevance_pct?: number | null
    abstained?: boolean
    safe_abstention?: boolean
    needs_review?: boolean
  }
}

type Statistics = {
  total_questions: number
  average_similarity: number
  citation_validity_rate: number | null
  average_citation_coverage: number | null
  average_citation_relevance: number | null
  unanswered_questions: number
  safe_abstention_rate: number | null
  messages: StatisticsMessage[]
}

type AnswerBlock = {
  type: 'paragraph' | 'heading' | 'unordered' | 'ordered'
  text?: string
  level?: number
  items?: string[]
}

function renderInline(text: string, keyPrefix: string) {
  const tokens = text.split(/(\*\*.+?\*\*|__.+?__|`[^`]+`|\*[^*]+\*)/g)
  return tokens.map((token, index) => {
    if ((token.startsWith('**') && token.endsWith('**')) || (token.startsWith('__') && token.endsWith('__'))) {
      return <strong key={keyPrefix + index}>{token.slice(2, -2)}</strong>
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return <code key={keyPrefix + index}>{token.slice(1, -1)}</code>
    }
    if (token.startsWith('*') && token.endsWith('*')) {
      return <em key={keyPrefix + index}>{token.slice(1, -1)}</em>
    }
    return token
  })
}

function AssistantContent({ content }: { content: string }) {
  const blocks: AnswerBlock[] = []
  let paragraph: string[] = []
  let listType: 'unordered' | 'ordered' | null = null
  let listItems: string[] = []

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
    paragraph = []
  }
  const flushList = () => {
    if (listType && listItems.length) blocks.push({ type: listType, items: listItems })
    listType = null
    listItems = []
  }

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || /^---+$/.test(line)) {
      flushParagraph()
      flushList()
      continue
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/)
    if (heading) {
      flushParagraph()
      flushList()
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] })
      continue
    }

    const unordered = line.match(/^[-*+]\s+(.+)$/)
    const ordered = line.match(/^\d+[.)]\s+(.+)$/)
    const nextListType = unordered ? 'unordered' : ordered ? 'ordered' : null
    if (nextListType) {
      flushParagraph()
      if (listType && listType !== nextListType) flushList()
      listType = nextListType
      listItems.push((unordered || ordered)![1])
      continue
    }

    flushList()
    paragraph.push(line)
  }
  flushParagraph()
  flushList()

  return (
    <div className="answer-content">
      {blocks.map((block, index) => {
        if (block.type === 'heading') {
          const Heading = block.level === 1 ? 'h2' : 'h3'
          return <Heading key={index}>{renderInline(block.text || '', 'heading-' + index + '-')}</Heading>
        }
        if (block.type === 'unordered' || block.type === 'ordered') {
          const List = block.type === 'unordered' ? 'ul' : 'ol'
          return (
            <List key={index}>
              {block.items?.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item, 'list-' + index + '-' + itemIndex + '-')}</li>)}
            </List>
          )
        }
        return <p key={index}>{renderInline(block.text || '', 'paragraph-' + index + '-')}</p>
      })}
    </div>
  )
}

function InfoTip({ text }: { text: string }) {
  return (
    <span className="info-tip" tabIndex={0} aria-label={text}>
      <span aria-hidden="true">i</span>
      <span className="info-tip-bubble" role="tooltip">{text}</span>
    </span>
  )
}

function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (localStorage.getItem('pdf-assistant-theme') === 'dark' ? 'dark' : 'light'))
  const [account, setAccount] = useState<Account | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authEmail, setAuthEmail] = useState('')
  const [authName, setAuthName] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [activeWorkspaceId, setActiveWorkspaceId] = useState('')
  const [workspaceDialog, setWorkspaceDialog] = useState<'create' | 'invite' | 'join' | null>(null)
  const [workspaceNameDraft, setWorkspaceNameDraft] = useState('')
  const [inviteRole, setInviteRole] = useState<'editor' | 'reader'>('editor')
  const [inviteCodeDraft, setInviteCodeDraft] = useState('')
  const [generatedInvite, setGeneratedInvite] = useState('')
  const [documents, setDocuments] = useState<PdfDocument[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const [page, setPage] = useState<PdfPage | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [activeConversationId, setActiveConversationId] = useState('')
  const [editingConversationId, setEditingConversationId] = useState('')
  const [conversationTitleDraft, setConversationTitleDraft] = useState('')
  const [activeView, setActiveView] = useState<'assistant' | 'statistics'>('assistant')
  const [statistics, setStatistics] = useState<Statistics>({ total_questions: 0, average_similarity: 0, citation_validity_rate: null, average_citation_coverage: null, average_citation_relevance: null, unanswered_questions: 0, safe_abstention_rate: null, messages: [] })
  const [question, setQuestion] = useState('')
  const [scope, setScope] = useState<'all' | 'selected'>('all')
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [deletingDocumentId, setDeletingDocumentId] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const [apiReady, setApiReady] = useState(false)
  const [modelReady, setModelReady] = useState(false)
  const [ocrAvailable, setOcrAvailable] = useState(false)
  const chatEndRef = useRef<HTMLDivElement>(null)
  const authInitStarted = useRef(false)
  const workspaceIdRef = useRef('')
  workspaceIdRef.current = activeWorkspaceId

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('pdf-assistant-theme', theme)
  }, [theme])

  async function apiFetch(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers)
    if (workspaceIdRef.current) headers.set('X-Workspace-ID', workspaceIdRef.current)
    return fetch(API_URL + path, { ...init, headers, credentials: 'include' })
  }

  const selectedDocument = documents.find((document) => document.id === selectedId)
  const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId)
  const canEditWorkspace = activeWorkspace ? activeWorkspace.role !== 'reader' : false

  async function refreshDocuments() {
    const response = await apiFetch('/api/documents')
    if (!response.ok) throw new Error('Impossible de charger les documents.')
    const result: PdfDocument[] = await response.json()
    setDocuments(result)
    setApiReady(true)
    setSelectedId((current) => current || result[0]?.id || '')
  }

  async function refreshConversations() {
    const response = await apiFetch('/api/conversations')
    if (!response.ok) throw new Error('Impossible de charger l’historique.')
    const result: ConversationSummary[] = await response.json()
    setConversations(result)
    return result
  }

  async function openConversation(conversationId: string, navigateToAssistant = true) {
    const response = await apiFetch('/api/conversations/' + conversationId)
    if (!response.ok) throw new Error('Cette conversation n’a pas pu être ouverte.')
    const result = await response.json()
    const restored: ChatMessage[] = result.messages.flatMap((item: { id: string; question: string; answer: string; sources: Citation[]; similarity: number; created_at: string }) => [
      { id: item.id + '-question', role: 'user' as const, content: item.question, created_at: item.created_at },
      { id: item.id, role: 'assistant' as const, content: item.answer, sources: item.sources, similarity: item.similarity, created_at: item.created_at },
    ])
    setActiveConversationId(conversationId)
    setMessages(restored)
    if (navigateToAssistant) setActiveView('assistant')
  }

  async function startConversation(navigateToAssistant = true) {
    const response = await apiFetch('/api/conversations', { method: 'POST' })
    if (!response.ok) throw new Error('Impossible de créer une conversation.')
    const result = await response.json()
    setActiveConversationId(result.id)
    setMessages([])
    if (navigateToAssistant) setActiveView('assistant')
    await refreshConversations()
  }

  async function saveConversationTitle(conversationId: string) {
    setError('')
    const title = conversationTitleDraft.trim()
    if (!title) {
      setError('Le nom de la conversation ne peut pas être vide.')
      return
    }
    const response = await apiFetch('/api/conversations/' + conversationId, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.detail || 'Le nom n’a pas pu être modifié.')
    setEditingConversationId('')
    setConversationTitleDraft('')
    await refreshConversations()
    if (activeView === 'statistics') await refreshStatistics()
  }

  async function deleteConversation(conversationId: string) {
    if (!window.confirm('Supprimer cette conversation et tous ses échanges ?')) return
    setError('')
    const response = await apiFetch('/api/conversations/' + conversationId, { method: 'DELETE' })
    if (!response.ok) {
      const result = await response.json().catch(() => ({}))
      throw new Error(result.detail || 'La conversation n’a pas pu être supprimée.')
    }
    setEditingConversationId('')
    const remaining = await refreshConversations()
    if (activeConversationId === conversationId) {
      if (remaining.length) await openConversation(remaining[0].id, activeView === 'assistant')
      else await startConversation(activeView === 'assistant')
    }
    if (activeView === 'statistics') await refreshStatistics()
  }

  async function refreshStatistics() {
    const response = await apiFetch('/api/statistics')
    if (!response.ok) throw new Error('Impossible de charger les statistiques.')
    setStatistics(await response.json())
  }

  async function loadWorkspaceContent(workspaceId: string, workspaceRole?: Workspace['role']) {
    workspaceIdRef.current = workspaceId
    setActiveWorkspaceId(workspaceId)
    setDocuments([])
    setConversations([])
    setMessages([])
    setSelectedId('')
    setActiveConversationId('')
    await refreshDocuments()
    const existing = await refreshConversations()
    if (existing.length) await openConversation(existing[0].id, false)
    else if ((workspaceRole || workspaces.find((item) => item.id === workspaceId)?.role) !== 'reader') await startConversation(false)
    await refreshStatistics()
    const [configResponse, ocrResponse] = await Promise.all([
      apiFetch('/api/config'),
      apiFetch('/api/ocr/status'),
    ])
    if (configResponse.ok) {
      const config = await configResponse.json()
      setModelReady(config.llm_configured)
    }
    if (ocrResponse.ok) {
      const status = await ocrResponse.json()
      setOcrAvailable(status.available)
    }
  }

  async function loadAccountWorkspaces(user: Account) {
    const response = await apiFetch('/api/workspaces')
    if (!response.ok) throw new Error('Impossible de charger vos espaces de travail.')
    const available: Workspace[] = await response.json()
    setAccount(user)
    setWorkspaces(available)
    if (!available.length) throw new Error('Aucun espace de travail n’est associé à ce compte.')
    const initialWorkspace = available.find((workspace) => workspace.role === 'owner') || available[0]
    await loadWorkspaceContent(initialWorkspace.id, initialWorkspace.role)
  }

  async function handleAuthentication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const route = authMode === 'register' ? '/api/auth/register' : '/api/auth/login'
    const payload = authMode === 'register'
      ? { email: authEmail, name: authName, password: authPassword }
      : { email: authEmail, password: authPassword }
    try {
      const response = await apiFetch(route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Connexion impossible.')
      await loadAccountWorkspaces(result.user)
      setAuthPassword('')
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Une erreur est survenue.')
    }
  }

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
    workspaceIdRef.current = ''
    setAccount(null)
    setWorkspaces([])
    setActiveWorkspaceId('')
    setDocuments([])
    setConversations([])
    setMessages([])
    setActiveConversationId('')
    setSelectedId('')
    setActiveView('assistant')
    setError('')
  }

  async function renameProfile() {
    const name = window.prompt('Quel nom souhaitez-vous afficher ?', account?.name || '')?.trim()
    if (!name || name === account?.name) return
    const response = await apiFetch('/api/auth/profile', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
    const result = await response.json()
    if (!response.ok) { setError(result.detail || 'Le nom n’a pas pu être modifié.'); return }
    setAccount(result)
  }

  async function handleWorkspaceChange(workspaceId: string) {
    setError('')
    try {
      await loadWorkspaceContent(workspaceId, workspaces.find((workspace) => workspace.id === workspaceId)?.role)
    } catch (workspaceError) {
      setError(workspaceError instanceof Error ? workspaceError.message : 'Impossible de changer d’espace.')
    }
  }

  async function createWorkspace() {
    const name = workspaceNameDraft.trim()
    if (!name) return
    const response = await apiFetch('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.detail || 'L’espace n’a pas pu être créé.')
    const listResponse = await apiFetch('/api/workspaces')
    const available: Workspace[] = await listResponse.json()
    setWorkspaces(available)
    setWorkspaceNameDraft('')
    setWorkspaceDialog(null)
    await loadWorkspaceContent(result.id, 'owner')
  }

  async function createInvitation() {
    const response = await apiFetch(`/api/workspaces/${activeWorkspaceId}/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: inviteRole }),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.detail || 'Le code d’invitation n’a pas pu être créé.')
    setGeneratedInvite(result.code)
  }

  async function joinWorkspace() {
    const response = await apiFetch('/api/workspaces/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: inviteCodeDraft.trim() }),
    })
    const result = await response.json()
    if (!response.ok) throw new Error(result.detail || 'Impossible de rejoindre cet espace.')
    const listResponse = await apiFetch('/api/workspaces')
    const available: Workspace[] = await listResponse.json()
    setWorkspaces(available)
    setInviteCodeDraft('')
    setWorkspaceDialog(null)
    await loadWorkspaceContent(result.id, result.role)
  }

  useEffect(() => {
    if (authInitStarted.current) return
    authInitStarted.current = true
    apiFetch('/api/auth/me')
      .then(async (response) => {
        if (!response.ok) throw new Error('unauthenticated')
        const user: Account = await response.json()
        await loadAccountWorkspaces(user)
      })
      .catch((initError: unknown) => {
        if (initError instanceof Error && initError.message !== 'unauthenticated') {
          setError(initError.message || 'L’API est indisponible.')
        }
      })
      .finally(() => {
        setAuthReady(true)
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    if (activeView === 'statistics') {
      refreshStatistics().catch((statisticsError) => {
        setError(statisticsError instanceof Error ? statisticsError.message : 'Les statistiques sont indisponibles.')
      })
    }
  }, [activeView])

  useEffect(() => {
    setPage(null)
    if (!selectedId) return
    apiFetch('/api/documents/' + selectedId + '/pages/' + pageNumber)
      .then(async (response) => {
        if (!response.ok) throw new Error('La page n’a pas pu être chargée.')
        return response.json() as Promise<PdfPage>
      })
      .then(setPage)
      .catch(() => setPage(null))
  }, [selectedId, pageNumber])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, asking])

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setError('')
    setUploading(true)
    const body = new FormData()
    body.append('file', file)

    try {
      const response = await apiFetch('/api/documents', { method: 'POST', body })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'Import impossible.')
      await refreshDocuments()
      setSelectedId(result.id)
      setPageNumber(1)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Une erreur est survenue.')
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(documentId: string) {
    const document = documents.find((item) => item.id === documentId)
    if (!document || deletingDocumentId) return
    if (!window.confirm(`Supprimer « ${document.filename} » et son texte indexé ? Cette action est définitive.`)) return
    setError('')
    setDeletingDocumentId(documentId)
    try {
      const response = await apiFetch('/api/documents/' + documentId, { method: 'DELETE' })
      if (!response.ok) throw new Error('Suppression impossible.')
      const remaining = documents.filter((document) => document.id !== documentId)
      setDocuments(remaining)
      if (selectedId === documentId) {
        setSelectedId(remaining[0]?.id || '')
        setPageNumber(1)
      }
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Une erreur est survenue.')
    } finally {
      setDeletingDocumentId('')
    }
  }

  async function handleAsk(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const currentQuestion = question.trim()
    if (!currentQuestion || asking || documents.length === 0) return

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: currentQuestion,
    }
    setMessages((current) => [...current, userMessage])
    setQuestion('')
    setAsking(true)
    setError('')

    try {
      const documentIds = scope === 'selected' && selectedId ? [selectedId] : []
      const response = await apiFetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: currentQuestion, document_ids: documentIds, conversation_id: activeConversationId || null }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || 'La question n’a pas pu être traitée.')
      const assistantMessage: ChatMessage = {
        id: result.id,
        role: 'assistant',
        content: result.answer,
        sources: result.sources,
        similarity: result.similarity,
        created_at: result.created_at,
      }
      setMessages((current) => [...current, assistantMessage])
      setActiveConversationId(result.conversation_id)
      void refreshConversations()
      if (activeView === 'statistics') void refreshStatistics()
    } catch (askError) {
      const assistantMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: askError instanceof Error ? askError.message : 'Une erreur est survenue.',
      }
      setMessages((current) => [...current, assistantMessage])
    } finally {
      setAsking(false)
    }
  }

  function openCitation(citation: Citation) {
    setSelectedId(citation.document_id)
    setPageNumber(citation.page_number)
  }

  if (!authReady) {
    return <main className="auth-shell"><section className="auth-card"><div className="brand-mark">PDF</div><h1>Assistant documentaire</h1><p>Vérification de votre session…</p></section></main>
  }

  if (!account) {
    return (
      <main className="auth-shell">
        <section className="auth-card">
          <div className="brand-mark" aria-hidden="true">PDF</div>
          <p className="eyebrow">ESPACE DOCUMENTAIRE SÉCURISÉ</p>
          <h1>{authMode === 'login' ? 'Bon retour' : 'Créer un compte'}</h1>
          <p className="auth-intro">Connectez-vous pour retrouver vos PDF et vos discussions privées.</p>
          {error && <div className="alert" role="alert">{error}</div>}
          <form className="auth-form" onSubmit={handleAuthentication}>
            {authMode === 'register' && <label>Nom complet<input autoComplete="name" value={authName} onChange={(event) => setAuthName(event.target.value)} required maxLength={80} /></label>}
            <label>Adresse e-mail<input type="email" autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} required maxLength={254} /></label>
            <label>Mot de passe<input type="password" autoComplete={authMode === 'register' ? 'new-password' : 'current-password'} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} required minLength={authMode === 'register' ? 10 : 1} maxLength={128} /></label>
            {authMode === 'register' && <small>10 caractères minimum. Un espace personnel sera créé automatiquement.</small>}
            {authMode === 'register' && <small>À la première inscription, les anciens PDF et discussions de cette installation seront associés à ce compte.</small>}
            <button type="submit" className="auth-submit">{authMode === 'login' ? 'Se connecter' : 'Créer mon compte'}</button>
          </form>
          <button className="auth-switch" onClick={() => { setAuthMode(authMode === 'login' ? 'register' : 'login'); setError('') }}>
            {authMode === 'login' ? 'Première visite ? Créer un compte' : 'J’ai déjà un compte'}
          </button>
          <p className="auth-security-note">Vos documents et conversations sont isolés par espace de travail.</p>
        </section>
      </main>
    )
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark" aria-hidden="true"><svg viewBox="0 0 40 40"><rect x="1" y="1" width="38" height="38" rx="10" fill="#10aa9b"/><path d="M11 8h12l7 7v17H11z" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round"/><path d="M23 8v8h7M15 22h11M15 27h11" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></svg></div>
        <div className="brand-copy">
          <h1>DOCMind</h1>
          <p>Bonjour, {account.name} · Votre assistant documentaire intelligent</p>
        </div>
        <div className="header-status">
          <span className={'status-pill ' + (apiReady ? 'online' : 'offline')}>
            <span />{apiReady ? 'API connectée' : 'API hors ligne'}
          </span>
          <span className={'status-pill ' + (modelReady ? 'online' : 'needs-config')}>
            <span />{modelReady ? 'IA prête' : 'Configuration IA requise'}
          </span>
          <button className="theme-toggle" onClick={() => setTheme((value) => value === 'light' ? 'dark' : 'light')} aria-label={theme === 'light' ? 'Activer le thème sombre' : 'Activer le thème clair'} title={theme === 'light' ? 'Thème sombre' : 'Thème clair'}>{theme === 'light' ? '☾' : '☀'}</button>
          <div className="account-menu"><button onClick={() => void renameProfile()}>Modifier le nom</button><button onClick={() => void handleLogout()}>Déconnexion</button></div>
        </div>
      </header>

      <div className={'workspace ' + (activeView === 'statistics' ? 'statistics-mode' : '')}>
        <aside className="library">
          <nav className="side-navigation" aria-label="Navigation principale">
            <button className={activeView === 'assistant' ? 'active' : ''} onClick={() => setActiveView('assistant')}>
              <span>✦</span> Assistant
            </button>
            <button className={activeView === 'statistics' ? 'active' : ''} onClick={() => setActiveView('statistics')}>
              <span>▥</span> Statistiques
            </button>
          </nav>
          <section className="workspace-switcher">
            <label htmlFor="workspace-select">ESPACE DE TRAVAIL</label>
            <select id="workspace-select" value={activeWorkspaceId} onChange={(event) => void handleWorkspaceChange(event.target.value)}>
              {workspaces.map((workspace) => <option value={workspace.id} key={workspace.id}>{workspace.name} · {workspace.role === 'owner' ? 'Propriétaire' : workspace.role === 'editor' ? 'Éditeur' : 'Lecteur'}</option>)}
            </select>
            <div className="workspace-actions">
              <button onClick={() => setWorkspaceDialog('create')}>+ Créer un espace</button>
              <button onClick={() => { setGeneratedInvite(''); setWorkspaceDialog('join') }}>Rejoindre avec un code</button>
              {activeWorkspace?.role === 'owner' && !activeWorkspace.is_personal && <button onClick={() => { setGeneratedInvite(''); setWorkspaceDialog('invite') }}>Inviter un membre</button>}
            </div>
          </section>
          <div className="section-heading">
            <div>
              <p className="eyebrow">ESPACE DOCUMENTAIRE</p>
              <h2>Mes documents</h2>
            </div>
            <span className="count">{documents.length}</span>
          </div>

          {canEditWorkspace && <label className={'upload-button ' + (uploading ? 'disabled' : '')}>
            <span className="plus">+</span>
            {uploading ? 'Import en cours…' : 'Importer un PDF'}
            <input type="file" accept="application/pdf,.pdf" onChange={handleUpload} disabled={uploading} />
          </label>}
          <p className="upload-note">PDF · 25 Mo maximum · 500 pages maximum</p>

          {loading ? (
            <p className="muted empty-note">Chargement des documents…</p>
          ) : documents.length === 0 ? (
            <div className="empty-library">
              <div className="empty-icon">▤</div>
              <strong>Votre bibliothèque est vide</strong>
              <span>Importez un PDF pour commencer.</span>
            </div>
          ) : (
            <ul className="document-list">
              {documents.map((document) => (
                <li className={'document-card ' + (selectedId === document.id ? 'selected' : '')} key={document.id}>
                  <button
                    className="document-select"
                    onClick={() => { setSelectedId(document.id); setPageNumber(1) }}
                  >
                    <span className="pdf-icon">PDF</span>
                    <span className="document-info">
                      <strong title={document.filename}>{document.filename}</strong>
                      <small>{document.page_count} pages</small>
                      <small className={document.status === 'ready' ? 'status-ready' : 'status-warning'}>
                        {document.status === 'ready' ? 'Texte indexé' : 'OCR nécessaire'}
                      </small>
                    </span>
                  </button>
                  {canEditWorkspace && <button
                    className="delete-document"
                    aria-label={'Supprimer ' + document.filename}
                    title="Supprimer ce PDF"
                    disabled={!!deletingDocumentId}
                    onClick={() => void handleDelete(document.id)}
                  >
                    <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 6h11M8 6V4.5h4V6m2.5 0-.6 10H6.1L5.5 6m2.5 3v4m4-4v4" /></svg>
                  </button>}
                </li>
              ))}
            </ul>
          )}

          <section className="conversation-history" aria-label="Historique des conversations">
            <div className="conversation-history-heading">
              <div>
                <p className="eyebrow">HISTORIQUE</p>
                <h3>Mes discussions</h3>
              </div>
              {canEditWorkspace && <button className="history-new-button" onClick={() => void startConversation()} aria-label="Nouvelle conversation" title="Nouvelle conversation">+</button>}
            </div>
            {conversations.length ? (
              <ul className="conversation-history-list">
                {conversations.map((conversation) => (
                  <li key={conversation.id}>
                    <div className="conversation-history-entry">
                      {editingConversationId === conversation.id && canEditWorkspace ? (
                        <form
                          className="conversation-rename-form"
                          onSubmit={(event) => {
                            event.preventDefault()
                            saveConversationTitle(conversation.id).catch((renameError: unknown) => setError(renameError instanceof Error ? renameError.message : 'Le nom n’a pas pu être modifié.'))
                          }}
                        >
                          <input
                            autoFocus
                            maxLength={70}
                            value={conversationTitleDraft}
                            onChange={(event) => setConversationTitleDraft(event.target.value)}
                            aria-label="Nouveau nom de la conversation"
                          />
                          <button type="submit" title="Enregistrer le nom" aria-label="Enregistrer">✓</button>
                          <button type="button" title="Annuler" aria-label="Annuler" onClick={() => { setEditingConversationId(''); setConversationTitleDraft('') }}>×</button>
                        </form>
                      ) : (
                        <>
                          <button
                            className={'conversation-history-item ' + (activeConversationId === conversation.id ? 'active' : '')}
                            onClick={() => openConversation(conversation.id).catch((historyError: unknown) => setError(historyError instanceof Error ? historyError.message : 'Cette conversation n’a pas pu être ouverte.'))}
                            title={conversation.title}
                          >
                            <strong>{conversation.title}</strong>
                            <small>{conversation.message_count} échange{conversation.message_count === 1 ? '' : 's'} · {new Date(conversation.updated_at).toLocaleDateString('fr-FR')}</small>
                          </button>
                          {canEditWorkspace && <div className="conversation-history-actions">
                            <button
                              title="Renommer la conversation"
                              aria-label={'Renommer ' + conversation.title}
                              onClick={() => { setEditingConversationId(conversation.id); setConversationTitleDraft(conversation.title); setError('') }}
                            >✎</button>
                            <button
                              title="Supprimer la conversation"
                              aria-label={'Supprimer ' + conversation.title}
                              onClick={() => deleteConversation(conversation.id).catch((deleteError: unknown) => setError(deleteError instanceof Error ? deleteError.message : 'La conversation n’a pas pu être supprimée.'))}
                            >×</button>
                          </div>}
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="history-empty">Vos nouvelles discussions apparaîtront ici.</p>}
          </section>

          <div className="privacy-note">
            <span>●</span>
            <p>Les PDF, la recherche et l’historique restent locaux. Seuls les passages retenus sont transmis au modèle configuré.</p>
          </div>
        </aside>

        {activeView === 'statistics' ? (
          <section className="statistics-page">
            {error && <div className="alert" role="alert">{error}</div>}
            <div className="statistics-heading">
              <div>
                <p className="eyebrow">VOTRE ACTIVITÉ</p>
                <h2>Statistiques & historique</h2>
                <p>Retrouvez vos échanges et consultez leur similarité sémantique indicative.</p>
              </div>
              <button className="secondary-action" onClick={() => setActiveView('assistant')}>Retour à l’assistant</button>
            </div>
            <div className="statistics-cards">
              <article><span className="stat-card-label">Questions enregistrées<InfoTip text="Nombre total de questions et réponses conservées dans l’historique local." /></span><strong>{statistics.total_questions}</strong></article>
              <article><span className="stat-card-label">Conversations<InfoTip text="Nombre de discussions distinctes enregistrées dans votre historique." /></span><strong>{conversations.length}</strong></article>
              <article><span className="stat-card-label">Similarité moyenne Q/R<InfoTip text="Proximité sémantique moyenne entre les questions et les réponses. Ce score ne mesure pas leur exactitude." /></span><strong>{statistics.average_similarity.toFixed(1)}%</strong></article>
              <article><span className="stat-card-label">Références citées valides<InfoTip text="Part des références comme [S1] qui correspondent bien aux sources fournies à l’assistant." /></span><strong>{statistics.citation_validity_rate === null ? '—' : `${statistics.citation_validity_rate.toFixed(1)}%`}</strong></article>
              <article><span className="stat-card-label">Phrases accompagnées d’une citation<InfoTip text="Part estimée des phrases de réponse qui comportent au moins une référence vers un passage source." /></span><strong>{statistics.average_citation_coverage === null ? '—' : `${statistics.average_citation_coverage.toFixed(1)}%`}</strong></article>
              <article><span className="stat-card-label">Similarité phrase / extrait cité<InfoTip text="Proximité de sens entre une phrase citée dans la réponse et l’extrait du PDF associé. C’est un indice, pas une preuve." /></span><strong>{statistics.average_citation_relevance === null ? '—' : `${statistics.average_citation_relevance.toFixed(1)}%`}</strong></article>
              <article><span className="stat-card-label">Abstentions prudentes sans source<InfoTip text="Parmi les questions sans passage retrouvé, part de celles où l’assistant indique qu’il ne peut pas répondre à partir des documents." /></span><strong>{statistics.safe_abstention_rate === null ? '—' : `${statistics.safe_abstention_rate.toFixed(1)}%`}</strong><small>{statistics.unanswered_questions} question(s) sans passage retrouvé</small></article>
            </div>
            <section className="chart-panel">
              <div className="panel-heading">
                <div><h3>Similarité par question</h3><p>Les 12 échanges les plus récents</p></div>
                <span className="chart-legend"><i /> Similarité question-réponse</span>
              </div>
              {statistics.messages.length ? (
                <div className="bar-chart">
                  {[...statistics.messages].slice(0, 12).reverse().map((item) => (
                    <div className="bar-row" key={item.id} title={item.question}>
                      <span className="bar-question">{item.question}</span>
                      <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, item.similarity))}%` }} /></div>
                      <strong>{item.similarity.toFixed(1)}%</strong>
                    </div>
                  ))}
                </div>
              ) : <div className="statistics-empty">Le graphique apparaîtra après votre première question.</div>}
            </section>
            <section className="history-panel">
              <div className="panel-heading"><div><h3>Historique des questions et réponses</h3><p>Les échanges sont sauvegardés sur cet ordinateur.</p></div></div>
              {statistics.messages.length ? (
                <div className="history-table-wrap"><table className="history-table">
                  <thead><tr>
                    <th title="Date et heure auxquelles la question a été posée.">Date <span className="table-info" aria-hidden="true">i</span></th>
                    <th title="Question envoyée à l’assistant documentaire.">Question <span className="table-info" aria-hidden="true">i</span></th>
                    <th title="Réponse générée à partir des passages retrouvés.">Réponse de l’assistant <span className="table-info" aria-hidden="true">i</span></th>
                    <th title="Nombre de passages du PDF utilisés comme sources.">Sources <span className="table-info" aria-hidden="true">i</span></th>
                    <th title="Part des références [S1], [S2], etc. qui existent parmi les sources retournées.">Réf. valides <span className="table-info" aria-hidden="true">i</span></th>
                    <th title="Part estimée des phrases de réponse accompagnées d’au moins une citation valide.">Couverture <span className="table-info" aria-hidden="true">i</span></th>
                    <th title="Proximité sémantique entre les phrases citées et les extraits PDF associés ; ce n’est pas un score de vérité.">Similarité extrait <span className="table-info" aria-hidden="true">i</span></th>
                    <th title="Indique si l’assistant a reconnu ne pas avoir de passage source suffisant.">Abstention <span className="table-info" aria-hidden="true">i</span></th>
                    <th title="À relire signale une citation absente ou invalide, une couverture incomplète, ou l’absence d’abstention sans source.">Revue <span className="table-info" aria-hidden="true">i</span></th>
                    <th title="Ouvre la discussion complète correspondante.">Discussion <span className="table-info" aria-hidden="true">i</span></th>
                  </tr></thead>
                  <tbody>{statistics.messages.map((item) => (
                    <tr key={item.id}>
                      <td>{new Date(item.created_at).toLocaleString('fr-FR')}</td>
                      <td className="history-question">{item.question}</td>
                      <td className="history-answer">{item.answer}</td>
                      <td>{item.sources.length}</td>
                      <td>{item.quality.citation_validity_pct == null ? '—' : `${item.quality.citation_validity_pct.toFixed(1)}%`}</td>
                      <td>{item.quality.citation_coverage_pct == null ? '—' : `${item.quality.citation_coverage_pct.toFixed(1)}%`}</td>
                      <td>{item.quality.citation_relevance_pct == null ? '—' : `${item.quality.citation_relevance_pct.toFixed(1)}%`}</td>
                      <td>{item.quality.safe_abstention === undefined ? '—' : item.quality.safe_abstention ? 'Prudente' : item.quality.abstained ? 'À vérifier' : 'Non nécessaire'}</td>
                      <td>{item.quality.needs_review === undefined ? '—' : item.quality.needs_review ? <span className="review-pill">À relire</span> : <span className="similarity-pill">OK</span>}</td>
                      <td><button className="table-action" onClick={() => void openConversation(item.conversation_id)}>Ouvrir</button></td>
                    </tr>
                  ))}</tbody>
                </table></div>
              ) : <div className="statistics-empty">Aucun échange enregistré pour le moment.</div>}
            </section>
            <p className="statistics-note">La similarité Q/R et la similarité phrase/extrait sont des indicateurs calculés par embeddings locaux, pas des preuves de vérité. La validité des références est vérifiée par rapport aux sources retournées ; la couverture est une estimation basée sur les phrases. Vérifiez les réponses marquées « À relire » et consultez toujours les passages du PDF.</p>
          </section>
        ) : <section className="chat-column">
          {error && <div className="alert" role="alert">{error}</div>}
          {!modelReady && apiReady && (
            <div className="setup-notice">
              <strong>La génération IA n’est pas configurée.</strong>
              <span>Ajoutez votre clé Gemini dans backend/.env puis redémarrez le serveur pour activer les réponses.</span>
            </div>
          )}

          <div className="chat-heading">
            <div>
              <p className="eyebrow">VOTRE ESPACE DOCUMENTAIRE</p>
              <h2>Bonjour {account.name} 👋</h2>
              <p className="chat-subtitle">Posez une question et trouvez rapidement l’information dans vos PDF.</p>
            </div>
            <label className="scope-control">
              <span>Rechercher dans</span>
              <select
                value={scope}
                onChange={(event) => setScope(event.target.value as 'all' | 'selected')}
                disabled={documents.length === 0}
              >
                <option value="all">Tous les documents</option>
                <option value="selected" disabled={!selectedDocument}>Document sélectionné</option>
              </select>
            </label>
            {canEditWorkspace && <button className="new-conversation" onClick={() => void startConversation()}>+ Nouvelle conversation</button>}
          </div>
          {!canEditWorkspace && <div className="setup-notice"><strong>Accès en lecture seule</strong><span>Vous pouvez consulter les documents et les discussions, mais pas importer de PDF ni poser de questions dans cet espace.</span></div>}

          {messages.length === 0 && documents.length > 0 && <section className="starter-suggestions">
            <h3>Suggestions pour commencer</h3>
            <div className="suggestion-grid">
              {[
                ['✦', 'Résumer un document', 'Obtenez l’essentiel en quelques lignes.', 'Résume les points principaux du document.'],
                ['⌕', 'Trouver une information', 'Recherchez une date, un chiffre ou un nom.', 'Quelles sont les informations les plus importantes ?'],
                ['≋', 'Comparer des documents', 'Repérez les différences entre plusieurs PDF.', 'Compare les informations principales de mes documents.'],
              ].map(([icon, title, description, prompt]) => <button key={title} onClick={() => setQuestion(prompt)} disabled={!canEditWorkspace}><span>{icon}</span><strong>{title}</strong><small>{description}</small></button>)}
            </div>
          </section>}

          <div className="conversation" aria-live="polite">
            {messages.length === 0 && (
              <div className="conversation-welcome">
                <div className="welcome-icon">✦</div>
                <h3>Interrogez vos documents</h3>
                <p>Les réponses seront fondées sur les passages trouvés et accompagnées de leurs pages.</p>
                {documents.length === 0 && <span>Commencez par importer un PDF dans la colonne de gauche.</span>}
              </div>
            )}

            {messages.map((message) => (
              <article className={'message ' + message.role} key={message.id}>
                <div className="message-avatar">{message.role === 'user' ? 'Vous' : 'IA'}</div>
                <div className="message-body">
                  <div className="message-content">{message.role === 'assistant' ? <AssistantContent content={message.content} /> : message.content}</div>
                  {!!message.sources?.length && (
                    <div className="sources">
                      <h4>Sources justificatives</h4>
                      {message.sources.map((source, index) => (
                        <button
                          className={`source-card source-card--tone-${index % 4}`}
                          key={source.id}
                          onClick={() => openCitation(source)}
                        >
                          <span className="source-label">{source.id}</span>
                          <span className="source-copy">
                            <strong>{source.filename}</strong>
                            <small>Page {source.page_number}</small>
                            <span className="source-excerpt">
                              <span className="excerpt-kicker">Extrait clé</span>
                              {source.excerpt}
                            </span>
                          </span>
                          <span className="source-open">Voir la page ↗</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}

            {asking && (
              <div className="thinking">
                <span className="message-avatar">IA</span>
                <span>Recherche des passages et préparation de la réponse…</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form className="question-form" onSubmit={handleAsk}>
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
              placeholder={documents.length ? 'Posez votre question sur les documents…' : 'Importez un PDF avant de poser une question'}
              maxLength={1000}
              disabled={documents.length === 0 || asking || !activeConversationId || !canEditWorkspace}
              rows={2}
            />
            <button type="submit" disabled={!question.trim() || documents.length === 0 || asking || !activeConversationId || !canEditWorkspace} aria-label="Envoyer la question">
              {asking ? '…' : '➤'}
            </button>
            <small>Entrée pour envoyer · Maj+Entrée pour un retour à la ligne</small>
          </form>
        </section>}

        {activeView === 'assistant' && <aside className="reader-column">
          {selectedDocument ? (
            <>
              <div className="reader-title">
                <span className="pdf-icon">PDF</span>
                <div>
                  <strong title={selectedDocument.filename}>{selectedDocument.filename}</strong>
                  <small>{selectedDocument.page_count} pages</small>
                </div>
              </div>
              <div className="reader-controls">
                <button onClick={() => setPageNumber((number) => Math.max(1, number - 1))} disabled={pageNumber <= 1}>‹</button>
                <span>{pageNumber} / {selectedDocument.page_count}</span>
                <button onClick={() => setPageNumber((number) => Math.min(selectedDocument.page_count, number + 1))} disabled={pageNumber >= selectedDocument.page_count}>›</button>
              </div>
              <iframe
                key={selectedId + '-' + pageNumber}
                title={'Aperçu de ' + selectedDocument.filename + ', page ' + pageNumber}
                src={API_URL + '/api/documents/' + selectedId + '/file?workspace_id=' + encodeURIComponent(activeWorkspaceId) + '#page=' + pageNumber + '&view=FitH'}
              />
              <div className="page-excerpt">
                <div className="page-excerpt-heading">
                  <div>
                    <p className="eyebrow">TEXTE DE LA PAGE</p>
                    <h3>Page {pageNumber}</h3>
                  </div>
                  <span className="page-tag">Source vérifiable</span>
                </div>
                {page?.text ? <p>{page.text}</p> : (
                  <p className="muted">{ocrAvailable ? 'Aucun texte extrait sur cette page.' : 'Le texte de cette page nécessite une reconnaissance OCR.'}</p>
                )}
              </div>
            </>
          ) : (
            <div className="reader-empty">
              <div className="empty-icon">▤</div>
              <strong>Aucun document sélectionné</strong>
              <span>Les pages des sources apparaîtront ici.</span>
            </div>
          )}
        </aside>}
      </div>
      {workspaceDialog && (
        <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setWorkspaceDialog(null) }}>
          <section className="workspace-dialog" role="dialog" aria-modal="true" aria-labelledby="workspace-dialog-title">
            <button className="dialog-close" onClick={() => setWorkspaceDialog(null)} aria-label="Fermer">×</button>
            {error && <div className="alert" role="alert">{error}</div>}
            {workspaceDialog === 'create' && (
              <>
                <p className="eyebrow">NOUVEL ESPACE</p>
                <h2 id="workspace-dialog-title">Créer un espace de travail</h2>
                <p>Un espace sépare les PDF et discussions d’un projet ou d’une équipe.</p>
                <form className="workspace-dialog-form" onSubmit={(event) => { event.preventDefault(); createWorkspace().catch((createError: unknown) => setError(createError instanceof Error ? createError.message : 'Création impossible.')) }}>
                  <label>Nom de l’espace<input autoFocus value={workspaceNameDraft} onChange={(event) => setWorkspaceNameDraft(event.target.value)} required minLength={2} maxLength={80} placeholder="Ex. Équipe Finance" /></label>
                  <button type="submit" className="auth-submit">Créer l’espace</button>
                </form>
              </>
            )}
            {workspaceDialog === 'invite' && (
              <>
                <p className="eyebrow">PARTAGER L’ESPACE</p>
                <h2 id="workspace-dialog-title">Inviter un membre</h2>
                {generatedInvite ? (
                  <div className="invite-result"><p>Transmets ce code à la personne invitée. Il est valable 7 jours et ne peut être utilisé qu’une fois.</p><code>{generatedInvite}</code><button onClick={() => navigator.clipboard.writeText(generatedInvite).then(() => window.alert('Code copié.')).catch(() => window.alert('Copie impossible, sélectionne le code manuellement.'))}>Copier le code</button></div>
                ) : (
                  <form className="workspace-dialog-form" onSubmit={(event) => { event.preventDefault(); createInvitation().catch((inviteError: unknown) => setError(inviteError instanceof Error ? inviteError.message : 'Invitation impossible.')) }}>
                    <label>Rôle de la personne<select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as 'editor' | 'reader')}><option value="editor">Éditeur — ajouter et gérer les documents</option><option value="reader">Lecteur — consulter uniquement</option></select></label>
                    <button type="submit" className="auth-submit">Générer un code d’invitation</button>
                  </form>
                )}
              </>
            )}
            {workspaceDialog === 'join' && (
              <>
                <p className="eyebrow">REJOINDRE UNE ÉQUIPE</p>
                <h2 id="workspace-dialog-title">Entrer un code d’invitation</h2>
                <p>Demande le code au propriétaire de l’espace de travail.</p>
                <form className="workspace-dialog-form" onSubmit={(event) => { event.preventDefault(); joinWorkspace().catch((joinError: unknown) => setError(joinError instanceof Error ? joinError.message : 'Impossible de rejoindre cet espace.')) }}>
                  <label>Code<input autoFocus value={inviteCodeDraft} onChange={(event) => setInviteCodeDraft(event.target.value)} required minLength={8} maxLength={64} /></label>
                  <button type="submit" className="auth-submit">Rejoindre l’espace</button>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  )
}

export default App

