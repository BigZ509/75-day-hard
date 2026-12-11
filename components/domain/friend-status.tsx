import type { MockFriend } from "@/lib/mock/today"

/** Compact friend status for Today: a short list, not a dashboard (the full feed is the Friends tab, T06). */
export function FriendStatus({ friends, total }: { friends: MockFriend[]; total: number }) {
  return (
    <section aria-labelledby="friends-heading">
      <h2 id="friends-heading" className="text-muted-foreground mb-1 text-sm font-semibold tracking-wide uppercase">
        Friends today
      </h2>
      <ul className="divide-y">
        {friends.map((friend) => (
          <li key={friend.name} className="flex min-h-12 items-center justify-between gap-3 text-base">
            <span>{friend.name}</span>
            <span className="text-muted-foreground tabular-nums">
              {friend.completed}/{total} done
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
