"use client"

import * as React from "react"

import { InlineError } from "@/components/domain/inline-error"
import { Field, RoadmapForm, TimeZoneSelect } from "@/components/domain/roadmap-forms"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { importRoadmap } from "@/features/roadmaps/actions"

/**
 * Import a roadmap from JSON (schema version 1). A chosen file is only read into the text box in the browser; only the
 * text is sent, and the server validates it again before one all-or-nothing database call.
 */
export function RoadmapImportForm({ defaultStart }: { defaultStart: string }) {
  const [json, setJson] = React.useState("")
  const [fileError, setFileError] = React.useState("")

  const readFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    setFileError("")
    if (!file) return
    if (file.size > 1_000_000) return setFileError("That file is too large (over 1 MB).")
    setJson(await file.text())
  }

  return (
    <RoadmapForm action={importRoadmap} label="Import roadmap" pendingLabel="Importing…">
      <div className="space-y-2">
        <Label htmlFor="roadmap-file">JSON file (optional)</Label>
        {/* No name: the file itself is never sent. */}
        <Input id="roadmap-file" type="file" accept=".json,application/json" onChange={readFile} className="file:mr-3 file:h-full" />
        {fileError ? <InlineError>{fileError}</InlineError> : null}
      </div>
      <div className="space-y-2">
        <Label htmlFor="roadmap-json">Or paste the JSON</Label>
        <Textarea
          id="roadmap-json"
          name="json"
          rows={6}
          required
          value={json}
          onChange={(event) => setJson(event.target.value)}
          spellCheck={false}
          className="max-h-64 font-mono"
        />
      </div>
      <Field label="Start date" name="start_date" type="date" required defaultValue={defaultStart} />
      <TimeZoneSelect />
    </RoadmapForm>
  )
}
