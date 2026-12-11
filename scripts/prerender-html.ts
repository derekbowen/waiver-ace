// Pure HTML helpers for the build-time page renderer (no build-tool imports, so tests can load it).
export const SITE = "https://www.rentalwaivers.com";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface Head { title: string; description: string; canonicalPath: string; noindex?: boolean }

/**
 * The homepage file is also the fallback for signed-in and signing routes, so its text cannot go
 * inside the app root. It goes in <noscript>: readers without JavaScript get the heading, text and
 * links, and browsers running the app never display it. Styling and icons are dropped to keep it small.
 */
export function applyHomeNoscript(shell: string, body: string): string {
  const plain = body
    .replace(/<(script|svg|video|style|noscript)\b[\s\S]*?<\/\1>/g, "")
    .replace(/<(img|video|source)\b[^>]*>/g, "")
    .replace(/ (class|style|aria-[a-z]+|data-[a-z-]+|tabindex|role|id)="[^"]*"/g, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  return shell.replace('<div id="root"></div>', () => `<div id="root"></div><noscript>${plain}</noscript>`);
}

/**
 * Lets the homepage show before the app's code arrives. The styled page waits in an inert <template>;
 * a tiny script copies it into the app root only at "/" in a browser with no saved sign-in and outside
 * the phone app, so signed-in and signing routes served by this same file still start empty.
 * The app replaces it when it starts. Videos keep their poster but not their source, so footage
 * does not compete with the app's code for the connection.
 */
export const HOME_FIRST_PAINT_SCRIPT =
  `(function(){try{var p=location.pathname;if(p!=="/"&&p!=="/index.html")return;if(window.Capacitor)return;` +
  `for(var i=0;i<localStorage.length;i++){if(/^sb-.*-auth-token$/.test(localStorage.key(i)||""))return}` +
  `var t=document.getElementById("home-first-paint"),r=document.getElementById("root");if(!t||!r||r.firstChild)return;` +
  `r.appendChild(t.content.cloneNode(true));document.documentElement.classList.add("first-paint")}catch(e){}})();`;

export function applyHomeFirstPaint(shell: string, body: string): string {
  const styled = body
    .replace(/<(script|noscript|template)\b[\s\S]*?<\/\1>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<video\b[^>]*>/g, (tag) => tag.replace(/ (src|autoplay|preload)="[^"]*"/g, ""));
  return shell.replace(
    '<div id="root"></div>',
    () => `<div id="root"></div><template id="home-first-paint">${styled}</template><script>${HOME_FIRST_PAINT_SCRIPT}</script>`,
  );
}

/** Puts a page's own head tags into the app shell, leaving the app root empty. */
export function applyHead(shell: string, head: Head): string {
  const url = `${SITE}${head.canonicalPath}`;
  const title = esc(head.title);
  const description = esc(head.description);
  // Function replacements: page text may contain "$" (prices), which string replacements would mangle.
  return shell
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, a) => a + description)
    .replace(/(<link rel="canonical" href=")[^"]*/, (_, a) => a + url)
    .replace(/(<meta property="og:url" content=")[^"]*/, (_, a) => a + url)
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + title)
    .replace(/(<meta name="twitter:title" content=")[^"]*/, (_, a) => a + title)
    .replace(/(<meta property="og:description" content=")[^"]*/, (_, a) => a + description)
    .replace(/(<meta name="twitter:description" content=")[^"]*/, (_, a) => a + description)
    .replace("</head>", () => `${head.noindex ? '<meta name="robots" content="noindex,follow">' : ""}</head>`);
}

/** Puts a page's own head tags and rendered body into the app shell. */
export function applyPage(shell: string, head: Head, body: string): string {
  return applyHead(shell, head).replace('<div id="root"></div>', () => `<div id="root">${body}</div>`);
}
