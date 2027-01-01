/// <reference types="next/image-types/global" />
"use client"

import type { StaticImageData } from "next/image"
import * as React from "react"

import sideEye from "./avatar-art/side-eye.svg"
import noComment from "./avatar-art/no-comment.svg"
import longHaul from "./avatar-art/long-haul.svg"
import lowBattery from "./avatar-art/low-battery.svg"
import finalLap from "./avatar-art/final-lap.svg"
import nightOwl from "./avatar-art/night-owl.svg"
import calmRival from "./avatar-art/calm-rival.svg"
import hype from "./avatar-art/hype.svg"
import coldBrew from "./avatar-art/cold-brew.svg"
import afterHours from "./avatar-art/after-hours.svg"
import slowBurn from "./avatar-art/slow-burn.svg"
import gracePeriod from "./avatar-art/grace-period.svg"
import nightRig from "./avatar-art/night-rig.svg"
import openRoad from "./avatar-art/open-road.svg"
import mountain from "./avatar-art/mountain.svg"
import cactus from "./avatar-art/cactus.svg"
import campfire from "./avatar-art/campfire.svg"
import kettlebell from "./avatar-art/kettlebell.svg"
import dumbbell from "./avatar-art/dumbbell.svg"
import highTop from "./avatar-art/high-top.svg"
import alarmClock from "./avatar-art/alarm-clock.svg"
import thermos from "./avatar-art/thermos.svg"
import dinerMug from "./avatar-art/diner-mug.svg"
import friedEgg from "./avatar-art/fried-egg.svg"
import pizzaSlice from "./avatar-art/pizza-slice.svg"
import noodleBowl from "./avatar-art/noodle-bowl.svg"
import bookStack from "./avatar-art/book-stack.svg"
import deskLamp from "./avatar-art/desk-lamp.svg"
import cassette from "./avatar-art/cassette.svg"
import headphones from "./avatar-art/headphones.svg"
import fuzzyDice from "./avatar-art/fuzzy-dice.svg"
import trafficCone from "./avatar-art/traffic-cone.svg"
import { pictureUrl, resolveAvatar } from "@/lib/avatars"
import { initialOf } from "@/lib/util/initial"
import { cn } from "@/lib/utils"

/** Imported, not in public/: the files get a permanent address, so phones keep them and no request passes the sign-in check. */
const ART: Record<string, StaticImageData> = {
  "side-eye": sideEye,
  "no-comment": noComment,
  "long-haul": longHaul,
  "low-battery": lowBattery,
  "final-lap": finalLap,
  "night-owl": nightOwl,
  "calm-rival": calmRival,
  hype,
  "cold-brew": coldBrew,
  "after-hours": afterHours,
  "slow-burn": slowBurn,
  "grace-period": gracePeriod,
  "night-rig": nightRig,
  "open-road": openRoad,
  mountain,
  cactus,
  campfire,
  kettlebell,
  dumbbell,
  "high-top": highTop,
  "alarm-clock": alarmClock,
  thermos,
  "diner-mug": dinerMug,
  "fried-egg": friedEgg,
  "pizza-slice": pizzaSlice,
  "noodle-bowl": noodleBowl,
  "book-stack": bookStack,
  "desk-lamp": deskLamp,
  cassette,
  headphones,
  "fuzzy-dice": fuzzyDice,
  "traffic-cone": trafficCone,
}

/** 24, 40 and 96 px: next to a comment, in a list, and on You. */
const SIZES = {
  small: { px: 24, className: "size-6 text-xs" },
  medium: { px: 40, className: "size-10" },
  large: { px: 96, className: "size-24 text-4xl" },
} as const
export type AvatarSize = keyof typeof SIZES

/**
 * A member's round avatar. Decorative: the member's name is always next to it, because two people may pick the same one.
 * Without an avatar, with one this version doesn't know, or when a picture can't be loaded (removed, no longer allowed,
 * offline), it shows their initial at the same size.
 */
export function Avatar({ name, avatar, size = "medium", className }: { name: string; avatar?: string | null; size?: AvatarSize; className?: string }) {
  const { px, className: sizeClass } = SIZES[size]
  const [failed, setFailed] = React.useState<string | null>(null)
  const shown = failed === avatar ? null : resolveAvatar(avatar)
  const src = shown ? ("builtIn" in shown ? ART[shown.builtIn.id]?.src : pictureUrl(shown.picture)) : undefined
  return (
    <span
      aria-hidden="true"
      data-slot="avatar"
      className={cn("bg-muted text-foreground inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium select-none", sizeClass, className)}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- private pictures must not pass through the image optimizer's cache
        <img
          key={src}
          // A picture can fail before React is listening (server-rendered page), so ask once more when it attaches.
          ref={(img) => {
            if (img?.complete && img.naturalWidth === 0) setFailed(avatar ?? null)
          }}
          src={src}
          alt=""
          width={px}
          height={px}
          decoding="async"
          draggable={false}
          onError={() => setFailed(avatar ?? null)}
          className="size-full object-cover"
        />
      ) : (
        initialOf(name)
      )}
    </span>
  )
}
