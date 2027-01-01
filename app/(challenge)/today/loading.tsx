/** The same page of frames, still empty, so nothing jumps when the day arrives. */
export default function TodayLoading() {
  return (
    <div className="space-y-5" aria-busy="true">
      <span role="status" className="sr-only">
        Loading today
      </span>
      <div aria-hidden="true" className="space-y-5 motion-safe:animate-pulse">
        <div className="space-y-2 pt-2">
          <div className="bg-muted h-[2.375rem] w-44" />
          <div className="bg-muted h-5 w-52" />
        </div>
        <div className="bleed grid grid-cols-6 grid-rows-[132px_132px_188px_118px] gap-[3px] *:bg-muted">
          <div className="col-span-4 row-span-2" />
          <div className="col-span-2" />
          <div className="col-span-2" />
          <div className="col-span-3" />
          <div className="col-span-3" />
          <div className="col-span-2" />
          <div className="col-span-2" />
          <div className="col-span-2" />
        </div>
      </div>
    </div>
  )
}
