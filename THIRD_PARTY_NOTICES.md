# Third-party notices

## Trophy UI
- Source: https://github.com/trophyso/ui
- Revision: commit `bf4d489d84833a1408fecba58b971337ef949f23` (2026-11-20)
- License: MIT (full text below)

| Local file | Upstream path | Status |
|---|---|---|
| `components/ui/streak-badge.tsx` | `apps/www/registry/trophy/ui/streak-badge.tsx` | unmodified |
| `components/ui/points-badge.tsx` | `apps/www/registry/trophy/ui/points-badge.tsx` | patched: label truncation on narrow screens |
| `components/ui/streak-card.tsx` | `apps/www/registry/trophy/ui/streak-card.tsx` | patched: unused import; forwards `referenceDate`/`onDayClick`; action button only with a handler, 44px |
| `components/ui/streak-calendar.tsx` | `apps/www/registry/trophy/ui/streak-calendar.tsx` | patched: week view fluid cells for phones, no dead buttons, today-icon and future-caption contrast; "today" follows `referenceDate` |
| `components/ui/button.tsx` | `apps/www/registry/trophy/ui/button.tsx` | unmodified |
| `app/trophy-minimal-theme.css` | `apps/www/content/themes/trophy-minimal-theme.css` | unmodified |

Each file starts with a provenance header, and every local change is marked `LOCKED75 patch` in the code.

```
MIT License

Copyright (c) 2026 Trophy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
