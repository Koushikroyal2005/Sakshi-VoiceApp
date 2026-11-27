import { useState } from 'react'
import { readAliases, saveAliases } from './voice-aliases'
export function VoiceAliases({
  actor,
  demo,
  relationship,
}: {
  actor: string
  demo: boolean
  relationship: string
}) {
  const [text, setText] = useState(() => (readAliases(actor, demo)[relationship] || []).join(', '))
  const [message, setMessage] = useState('')
  return (
    <details className="v6-alias-editor">
      <summary>Names you use when speaking</summary>
      <p>
        For example: Sharma aunty, upstairs house. Saved only for your account on this browser;
        never sent to the other person.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          try {
            saveAliases(actor, demo, relationship, text)
            setMessage('Names saved. You can use them in your next voice request.')
          } catch (e) {
            setMessage(e instanceof Error ? e.message : 'Could not save names on this phone.')
          }
        }}
      >
        <label>
          Alternative names, separated by commas
          <input value={text} maxLength={520} onChange={(e) => setText(e.target.value)} />
        </label>
        <button className="v4-secondary">Save speaking names</button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  )
}
