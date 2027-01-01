import { EmptyFrame, Frame } from "@/components/domain/frame"
import { PageHeader } from "@/components/domain/page-header"
import { PencilLoop, PencilTick, PencilUnderline } from "@/components/domain/pencil"
import { ThemePicker } from "@/components/domain/theme-picker"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { SLOTS, SLOT_LABELS } from "@/lib/challenge/slots"

/** Drawn test pictures (no real photos): an evening road, a dim gym, a white step counter taller than two widths. */
const picture = (width: number, height: number, body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`)}`
const ROAD = picture(600, 750, `<path fill="#e9a27c" d="M0 0h600v750H0z"/><circle cx="410" cy="300" r="70" fill="#fdeac0"/><path fill="#7d5a78" d="M0 390l170-110 140 90 120-70 170 90v360H0z"/><path fill="#34343f" d="M0 440h600v310H0z"/><path fill="#565763" d="M270 440h60l190 310H80z"/><path fill="#f2d98a" d="M296 470h8l4 60h-16zM290 570h20l6 180h-32z"/>`)
const DIM = picture(600, 750, `<path fill="#17130f" d="M0 0h600v750H0z"/><ellipse cx="430" cy="60" rx="200" ry="60" fill="#5c4d2e"/><g transform="rotate(-7 300 380)"><path fill="#26221f" d="M120 120h26v500h-26zM380 100h26v540h-26z"/><path fill="#5a544d" d="M20 350h560v14H20z"/><circle cx="70" cy="357" r="80" fill="#1e1c1c"/><circle cx="530" cy="357" r="80" fill="#1f1d1e"/></g>`)
const STEPS = picture(600, 1300, `<path fill="#fff" d="M0 0h600v1300H0z"/><g font-family="Helvetica,Arial" font-weight="700"><text x="40" y="130" font-size="52">Steps</text><text x="40" y="330" font-size="76">10,412</text></g><g fill="#e8603c"><path d="M60 700h40V560H60zM140 700h40V470h-40zM220 700h40V600h-40zM300 700h40V430h-40zM380 700h40V520h-40zM460 700h40V640h-40z"/></g><path fill="#eee" d="M40 800h520v150H40zM40 980h520v150H40z"/>`)

const TOKENS = ["background", "card", "muted", "accent", "border", "input", "muted-foreground", "foreground", "pencil", "ring", "warning"]
const clock = (minute: number) => `${((Math.floor(minute / 60) + 11) % 12) + 1}:${String(minute % 60).padStart(2, "0")} ${minute < 720 ? "AM" : "PM"}`

/** Every frame and pencil state in one place, with made-up data. For developers; no app screen links here. */
export default function StylePage() {
  return (
    <main className="mx-auto w-full max-w-md space-y-7 px-4 pt-4 pb-12">
      <PageHeader title="Day 18" after="of 75" end={<p className="font-semibold">6-day streak</p>}>
        <b className="font-semibold">Page header.</b> One line of facts under it.
      </PageHeader>

      <section className="space-y-2">
        <h2 className="text-xl font-bold tracking-tight">Frames</h2>
        <div className="bleed grid grid-cols-2 gap-[3px]">
          <Cell note="photo">
            <Frame state="done" slotId="movement" title="Movement" detail="7:32 AM" minute={452} photo={{ src: ROAD, alt: "Your Movement photo" }} />
          </Cell>
          <Cell note="photo, onlyYou">
            <Frame state="done" slotId="workout" title="Workout" detail="6:24 PM" minute={1104} photo={{ src: DIM, alt: "Your Workout photo" }} onlyYou />
          </Cell>
          <Cell note="tall screenshot">
            <Frame state="done" slotId="movement" title="Movement" detail="9:10 PM" minute={1270} photo={{ src: STEPS, alt: "Your Movement photo" }} />
          </Cell>
          <Cell note="photo that can't load">
            <Frame state="done" slotId="nutrition" title="Nutrition" detail="1:15 PM" minute={795} photo={{ src: "data:image/png;base64,AA==", alt: "Your Nutrition photo" }} />
          </Cell>
          <Cell note="open, camera">
            <Frame state="open" camera slotId="workout" title="Workout" detail="Photo needed, 20 XP" />
          </Cell>
          <Cell note="open">
            <Frame state="open" slotId="career" title="Career / skill" detail="60 min log, 20 XP" />
          </Cell>
        </div>
        <div className="bleed grid grid-cols-4 gap-[3px]">
          {(["draft", "pending", "retrying", "failed"] as const).map((draft) => (
            <div key={draft} className="h-32">
              <Frame state="open" slotId="reading" title="Reading" detail="10 XP" draft={draft} />
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-xl font-bold tracking-tight">Finished without a photo</h2>
        <div className="bleed grid grid-cols-4 gap-[3px]">
          {SLOTS.map((slot, i) => {
            const minute = [385, 480, 640, 800, 965, 1050, 1120, 1330][i]
            return (
              <div key={slot.id} className="h-32">
                <Frame state="done" slotId={slot.id} title={SLOT_LABELS[slot.id].title} detail={clock(minute)} minute={minute} />
              </div>
            )
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold tracking-tight">Pencil</h2>
        <div className="flex justify-between">
          <b className="font-semibold">Christopher-James</b>
          <span className="text-muted-foreground">8 of 8</span>
        </div>
        <div className="relative">
          <ul aria-label="8 of 8 done" className="grid h-12 grid-cols-8 gap-[2px]">
            {SLOTS.map((slot, i) => (
              <li key={slot.id}>
                <Frame state="done" slotId={slot.id} minute={380 + i * 130} photo={i === 1 ? { src: ROAD, alt: "" } : i === 4 ? { src: DIM, alt: "" } : undefined} />
              </li>
            ))}
          </ul>
          <PencilLoop label="Perfect day" />
        </div>
        <ul aria-label="5 of 8 done" className="grid h-12 grid-cols-8 gap-[2px]">
          {SLOTS.map((slot, i) => (
            <li key={slot.id}>{i < 5 ? <Frame state="done" slotId={slot.id} minute={420 + i * 110} /> : <EmptyFrame />}</li>
          ))}
        </ul>
        <div className="flex items-end justify-between gap-4 pt-2">
          <p className="relative px-3 py-1 text-4xl font-bold tracking-tighter">
            Perfect day
            <PencilLoop width={5} animate />
          </p>
          <p className="grid justify-items-center gap-1 font-bold">
            Today
            <PencilUnderline className="w-10" />
          </p>
          <span className="relative block size-13">
            <Frame state="done" slotId="movement" minute={600} photo={{ src: ROAD, alt: "" }} />
            <PencilTick className="absolute top-1 right-1" label="Perfect day" />
          </span>
          <span className="bg-card relative grid size-13 place-items-center font-semibold">
            100
            <PencilTick className="absolute top-1 right-1" />
          </span>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold tracking-tight">Controls</h2>
        <Button className="w-full">Submit for 20 XP</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline">Retake</Button>
          <Button variant="secondary">Library</Button>
        </div>
        <Input aria-label="Example field" placeholder="Example field" />
        <Alert variant="destructive">
          <AlertDescription>Couldn&apos;t send the photo. Check your connection and try again.</AlertDescription>
        </Alert>
        <ThemePicker />
      </section>

      <ul aria-label="Color tokens" className="grid grid-cols-3 gap-2 text-[13px]">
        {TOKENS.map((token) => (
          <li key={token}>
            <span className="border-input block h-9 border" style={{ background: `var(--${token})` }} />
            {token}
          </li>
        ))}
      </ul>
    </main>
  )
}

function Cell({ note, children }: { note: string; children: React.ReactNode }) {
  return (
    <figure>
      <div className="h-44">{children}</div>
      <figcaption className="text-muted-foreground px-2 py-1 text-[13px]">{note}</figcaption>
    </figure>
  )
}
