/** Pages a signed-out visitor may open (D-018). Everything else redirects to sign-in. */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/start" ||
    pathname === "/sign-in" ||
    pathname.startsWith("/join/") ||
    pathname === "/playground" ||
    pathname.startsWith("/playground/")
  )
}
