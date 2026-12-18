import type { Subject, WorkspaceFile } from '../types/workspace';
import janomechPdfUrl from '../assets/it111/Group_4_JANOMECH_Style.pdf?url';
import lmsBriefPdfUrl from '../assets/it111/IT111_Assessment_2_LMS_Brief.pdf?url';
import module5PdfUrl from '../assets/it111/Module_5_Group_4_Communication.pdf?url';
import cybersafePdfUrl from '../assets/it111/Cybersafe_Student_Guide.pdf?url';
import sdgActivityPdfUrl from '../assets/it111/Group_4_SDG_Activity.pdf?url';

const PORTAL_STYLE_RE = /<style\b[^>]*data-portal-css=["']true["'][^>]*>([\s\S]*?)<\/style>/i;
const ANY_STYLE_RE = /<style\b[^>]*>([\s\S]*?)<\/style>/i;

function byteLength(text: string): number {
  try {
    return new TextEncoder().encode(text).length;
  } catch {
    return text.length;
  }
}

export function stripCssFences(rawCss: string): string {
  const trimmed = (rawCss || '').trim();
  const fenced = trimmed.match(/^```(?:css)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  return (fenced ? fenced[1] : trimmed).trim();
}

export function splitPortalHtml(rawHtml: string): {
  html: string;
  css: string;
  hasEmbeddedPortalCss: boolean;
} {
  const source = rawHtml || '';
  const tagged = source.match(PORTAL_STYLE_RE);
  if (tagged) {
    return {
      html: source.replace(PORTAL_STYLE_RE, '').replace(/\n{3,}/g, '\n\n').trim(),
      css: stripCssFences(tagged[1]),
      hasEmbeddedPortalCss: true,
    };
  }
  const generic = source.match(ANY_STYLE_RE);
  if (generic) {
    return {
      html: source.replace(ANY_STYLE_RE, '').replace(/\n{3,}/g, '\n\n').trim(),
      css: stripCssFences(generic[1]),
      hasEmbeddedPortalCss: true,
    };
  }
  return {
    html: source,
    css: '',
    hasEmbeddedPortalCss: false,
  };
}

export function combinePortalHtml(rawHtml: string, rawCss: string): string {
  const cleanCss = stripCssFences(rawCss);
  const strippedHtml = (rawHtml || '')
    .replace(PORTAL_STYLE_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const styleBlock = cleanCss
    ? `  <style data-portal-css="true">\n${cleanCss}\n  </style>\n`
    : '';

  if (/<\/head>/i.test(strippedHtml)) {
    return strippedHtml.replace(/<\/head>/i, `${styleBlock}</head>`);
  }
  if (/<html\b[^>]*>/i.test(strippedHtml)) {
    return strippedHtml.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>\n${styleBlock}</head>\n`);
  }
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    styleBlock ? styleBlock.trimEnd() : '',
    '</head>',
    '<body>',
    strippedHtml,
    '</body>',
    '</html>',
  ]
    .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
    .join('\n');
}

export function stripStylesheetLink(rawHtml: string, cssFileName: string): string {
  const targetBase = cssFileName.split(/[\\/]/).pop()?.toLowerCase() || '';
  if (!targetBase) return rawHtml;
  return rawHtml.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>\s*/gi,
    (full, href: string) => {
      const hrefBase = href.split(/[\\/]/).pop()?.split('?')[0]?.toLowerCase() || '';
      return hrefBase === targetBase ? '' : full;
    }
  );
}

export function isCombinedPortalFile(file: WorkspaceFile): boolean {
  if (file.isPortal) return true;
  if (file.language === 'html' || /\.html?$/i.test(file.file_name)) {
    return PORTAL_STYLE_RE.test(file.content || '');
  }
  return false;
}

export function isHtmlWebFile(file: WorkspaceFile): boolean {
  return Boolean(file.isPortal || file.language === 'html' || /\.html?$/i.test(file.file_name));
}

function normalizeStem(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(\d+\)/g, '')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findMatchingCssFile(
  htmlFile: WorkspaceFile,
  allFiles: WorkspaceFile[],
  htmlSource?: string
): WorkspaceFile | undefined {
  const candidates = allFiles.filter(
    (f) =>
      f.id !== htmlFile.id &&
      (f.subject || '') === (htmlFile.subject || '') &&
      (f.language === 'css' || /\.css$/i.test(f.file_name))
  );
  if (candidates.length === 0) return undefined;

  const source = htmlSource ?? htmlFile.content ?? '';
  const linkMatches = Array.from(
    source.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi)
  ).concat(
    Array.from(
      source.matchAll(/<link\b[^>]*href=["']([^"']+\.css[^"']*)["'][^>]*rel=["']stylesheet["'][^>]*>/gi)
    )
  );

  for (const match of linkMatches) {
    const hrefBase = (match[1] || '').split(/[\\/]/).pop()?.split('?')[0]?.toLowerCase() || '';
    const exact = candidates.find((c) => c.file_name.toLowerCase() === hrefBase);
    if (exact) return exact;
    const hrefStem = normalizeStem(hrefBase);
    if (hrefStem) {
      const stemMatch = candidates.find((c) => normalizeStem(c.file_name) === hrefStem);
      if (stemMatch) return stemMatch;
    }
  }

  const htmlStem = normalizeStem(htmlFile.file_name);
  if (htmlStem && htmlStem !== 'index') {
    const sameStem = candidates.find((c) => normalizeStem(c.file_name) === htmlStem);
    if (sameStem) return sameStem;

    const htmlTokens = new Set(htmlStem.split(' ').filter((t) => t.length > 2));
    let best: { file: WorkspaceFile; score: number } | null = null;
    for (const c of candidates) {
      const tokens = normalizeStem(c.file_name).split(' ').filter((t) => t.length > 2);
      const overlap = tokens.filter((t) => htmlTokens.has(t)).length;
      if (overlap > 0 && (!best || overlap > best.score)) {
        best = { file: c, score: overlap };
      }
    }
    if (best) return best.file;
  }

  const defaultStyle = candidates.find((c) => /^styles?\.css$/i.test(c.file_name));
  if (defaultStyle) return defaultStyle;
  return candidates.length === 1 ? candidates[0] : undefined;
}

// ---------------------------------------------------------------------------
// Portal 1: CommTech - IT Communication Campaign (Group 4 - BSIT 1D)
// Matched from: index (2).html + style (1).css (markdown fences removed)
// ---------------------------------------------------------------------------

const COMMTECH_CIRCUIT_BG_URI =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240"><rect width="240" height="240" fill="#1d272c"/><g fill="none" stroke="#90A4AE" stroke-opacity="0.22" stroke-width="1.5"><path d="M0 40h60l20 20h60l20-20h80"/><path d="M0 120h40l20-20h40l20 20h120"/><path d="M0 200h90l20-20h50l20 20h60"/><path d="M60 0v40M140 60v60M180 40v80M100 100v80M200 120v80M40 120v120"/></g><g fill="#90A4AE" fill-opacity="0.32"><circle cx="60" cy="40" r="3"/><circle cx="140" cy="60" r="3"/><circle cx="180" cy="40" r="3"/><circle cx="100" cy="100" r="3"/><circle cx="140" cy="120" r="3"/><circle cx="180" cy="120" r="3"/><circle cx="200" cy="120" r="3"/><circle cx="100" cy="180" r="3"/><circle cx="160" cy="180" r="3"/><circle cx="40" cy="120" r="3"/></g></svg>`
  );

const COMMTECH_CSS = `/* GENERAL SETTINGS */

* {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
}

html {
    scroll-behavior: smooth;
}

body {
    font-family: Arial, sans-serif;
    color: #ECEFF1;

    /* Circuit Board Background */
    background:
        linear-gradient(
            rgba(38, 50, 56, 0.90),
            rgba(38, 50, 56, 0.95)
        ),
        url("${COMMTECH_CIRCUIT_BG_URI}");

    background-size: cover, 240px 240px;
    background-position: center;
    background-attachment: fixed;
}

/* HEADER */

header {
    background: #263238;
    padding: 20px 6%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 2px solid #90A4AE;
    flex-wrap: wrap;
    gap: 15px;
}

.logo {
    font-size: 28px;
    font-weight: bold;
    color: #ECEFF1;
}

.logo span {
    color: #90A4AE;
}

nav a {
    color: #ECEFF1;
    text-decoration: none;
    margin: 10px;
    font-weight: bold;
    transition: 0.3s;
}

nav a:hover {
    color: #90A4AE;
}

/* HERO */

.hero {
    text-align: center;
    padding: 90px 20px;
    background: rgba(38, 50, 56, 0.75);
}

.hero h1 {
    font-size: 38px;
    color: #ECEFF1;
    margin-bottom: 15px;
}

.hero p {
    font-size: 18px;
    margin-bottom: 25px;
}

/* BUTTON */

.btn {
    display: inline-block;
    background: #78909C;
    color: #263238;
    padding: 12px 25px;
    text-decoration: none;
    border-radius: 8px;
    font-weight: bold;
    transition: 0.3s;
}

.btn:hover {
    background: #ECEFF1;
    color: #263238;
}

/* SECTIONS */

section {
    background: rgba(69, 90, 100, 0.92);
    border: 1px solid #90A4AE;
    border-radius: 12px;
    padding: 30px;
    margin: 25px auto;
    width: 90%;
    max-width: 1150px;

    box-shadow: 0 0 12px rgba(144, 164, 174, 0.20);
}

section h2 {
    color: #ECEFF1;
    margin-bottom: 18px;
    font-size: 26px;
}

section p {
    line-height: 1.7;
    margin-bottom: 10px;
}

section ul,
section ol {
    padding-left: 25px;
    line-height: 2;
}

/* DOS AND DON'TS */

.two-columns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 25px;
}

.do {
    color: #ECEFF1;
    margin-bottom: 12px;
}

.dont {
    color: #90A4AE;
    margin-bottom: 12px;
}

/* PRINCIPLES */

.principles {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 12px;
}

.principles div {
    text-align: center;
    padding: 18px 8px;
    border: 1px solid #90A4AE;
    border-radius: 8px;
    color: #ECEFF1;
    font-weight: bold;
    background: rgba(38, 50, 56, 0.65);
}

/* CALL TO ACTION */

.call-action {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    gap: 25px;
    background: rgba(38, 50, 56, 0.90);
}

.action-text h3 {
    margin-bottom: 15px;
    color: #ECEFF1;
}

.action-text p {
    margin-bottom: 20px;
}

/* RESPONSIBLE MEDIA IMAGE */

.action-image {
    width: 100%;
    max-width: 520px;
    margin: auto;
}

.action-image img,
.action-image svg {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 10px;
    border: 2px solid #90A4AE;
    background: #263238;
}

/* REFERENCES */

#references a {
    color: #ECEFF1;
    overflow-wrap: anywhere;
    transition: 0.3s;
}

#references a:hover {
    color: #90A4AE;
}

/* FOOTER */

footer {
    text-align: center;
    padding: 25px;
    background: #263238;
    border-top: 2px solid #90A4AE;
    line-height: 1.8;
    color: #ECEFF1;
}

/* RESPONSIVE DESIGN */

@media (max-width: 768px) {

    header {
        flex-direction: column;
    }

    nav {
        text-align: center;
    }

    .hero h1 {
        font-size: 28px;
    }

    .two-columns,
    .call-action {
        grid-template-columns: 1fr;
    }

    .principles {
        grid-template-columns: repeat(2, 1fr);
    }

}

@media (max-width: 450px) {

    .principles {
        grid-template-columns: 1fr 1fr;
    }

    section {
        padding: 20px;
        width: 94%;
    }

    .hero h1 {
        font-size: 25px;
    }

    nav a {
        display: inline-block;
        margin: 6px;
    }

}`;

const COMMTECH_HTML = `<!DOCTYPE html>
<html lang="en">

<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>CommTech - IT Communication Campaign</title>
</head>

<body>

    <header>
        <div class="logo">Comm<span>Tech</span></div>
        <nav>
            <a href="#home">Home</a>
            <a href="#about">About</a>
            <a href="#concepts">Concepts</a>
            <a href="#netiquette">Netiquette</a>
            <a href="#action">Call to Action</a>
            <a href="#references">References</a>
        </nav>
    </header>

    <section class="hero" id="home">
        <h1>CommTech - IT Communication Campaign</h1>
        <p>Bridging Humans Through Respectful and Responsible Online Communication</p>
        <a href="#netiquette" class="btn">Learn More</a>
    </section>

    <section id="about">
        <h2>About the Campaign</h2>
        <p>
            Online communication allows people to share ideas,
            information, and opinions. However, people must
            communicate respectfully and responsibly to avoid
            cyberbullying, misinformation, and misunderstandings.
            This campaign promotes proper online behavior or
            netiquette among young learners.
        </p>
    </section>

    <section id="concepts">
        <h2>Key Concepts</h2>
        <ul>
            <li>Netiquette and respectful communication</li>
            <li>Cyberbullying awareness</li>
            <li>Responsible sharing of information</li>
            <li>Respecting other people's opinions</li>
            <li>Protecting online privacy</li>
        </ul>
    </section>

    <section>
        <h2>Examples of Responsible Communication</h2>
        <ol>
            <li>Use polite and respectful words in online conversations.</li>
            <li>Think before posting or commenting.</li>
            <li>Verify information before sharing it.</li>
            <li>Respect different opinions and beliefs.</li>
            <li>Report cyberbullying and avoid harmful comments.</li>
        </ol>
    </section>

    <section id="netiquette">
        <h2>Dos and Don'ts of Online Communication</h2>

        <div class="two-columns">
            <div>
                <h3 class="do">DO</h3>
                <p>✔ Be kind and respectful.</p>
                <p>✔ Think before sending messages.</p>
                <p>✔ Respect other people's privacy.</p>
                <p>✔ Check information before sharing.</p>
            </div>

            <div>
                <h3 class="dont">DON'T</h3>
                <p>✘ Don't spread fake information.</p>
                <p>✘ Don't insult or threaten others.</p>
                <p>✘ Don't share private information.</p>
                <p>✘ Don't participate in cyberbullying.</p>
            </div>
        </div>
    </section>

    <section>
        <h2>Real-Life Scenario</h2>
        <p>
            A classmate shares incorrect information in a
            class group chat. Instead of making fun of the
            classmate, respond politely and provide the correct
            information from a reliable source. This shows
            respect and prevents misunderstandings.
        </p>
    </section>

    <section>
        <h2>Core Principles of Online Communication</h2>

        <div class="principles">
            <div>Respect</div>
            <div>Kindness</div>
            <div>Honesty</div>
            <div>Privacy</div>
            <div>Accuracy</div>
            <div>Responsibility</div>
            <div>Empathy</div>
            <div>Clear Communication</div>
        </div>
    </section>

    <section class="call-action" id="action">
        <div class="action-text">
            <h2>Call to Action</h2>
            <h3>Think Before You Click. Respect Before You Send.</h3>
            <p>
                Help make the Internet a safer and friendlier
                place. Communicate with kindness, respect others,
                check facts, and stand against cyberbullying.
            </p>

            <a href="https://www.technical-communication.org/technical-communication" target="_blank"
                rel="noopener noreferrer" class="btn">
                Learn More
            </a>
        </div>

        <div class="action-image">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420" role="img" aria-label="Responsible Media Use - Think Before You Click, Respect Before You Send">
                <defs>
                    <linearGradient id="ct-bg" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#263238" />
                        <stop offset="100%" stop-color="#37474F" />
                    </linearGradient>
                </defs>
                <rect width="640" height="420" fill="url(#ct-bg)" />
                <g stroke="#90A4AE" stroke-opacity="0.22" stroke-width="1.5" fill="none">
                    <path d="M40 70h110l30 30h80" />
                    <path d="M600 70H490l-30 30h-80" />
                    <path d="M40 350h140l30-30h60" />
                    <path d="M600 350H460l-30-30h-60" />
                    <circle cx="320" cy="175" r="96" stroke-dasharray="6 6" />
                </g>
                <g transform="translate(230 105)">
                    <rect x="0" y="18" width="110" height="72" rx="14" fill="#455A64" stroke="#90A4AE" stroke-width="2.5" />
                    <path d="M24 90l-12 20 28-20" fill="#455A64" stroke="#90A4AE" stroke-width="2.5" stroke-linejoin="round" />
                    <line x1="22" y1="44" x2="86" y2="44" stroke="#ECEFF1" stroke-width="4" stroke-linecap="round" />
                    <line x1="22" y1="62" x2="68" y2="62" stroke="#B0BEC5" stroke-width="4" stroke-linecap="round" />
                    <rect x="74" y="54" width="106" height="68" rx="14" fill="#263238" stroke="#ECEFF1" stroke-width="2.5" />
                    <path d="M156 122l12 18-28-18" fill="#263238" stroke="#ECEFF1" stroke-width="2.5" stroke-linejoin="round" />
                    <circle cx="104" cy="88" r="14" fill="#78909C" />
                    <path d="M97 88l5 5 10-10" fill="none" stroke="#263238" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
                    <line x1="128" y1="82" x2="160" y2="82" stroke="#ECEFF1" stroke-width="4" stroke-linecap="round" />
                    <line x1="128" y1="96" x2="150" y2="96" stroke="#90A4AE" stroke-width="4" stroke-linecap="round" />
                </g>
                <text x="320" y="302" text-anchor="middle" fill="#ECEFF1" font-family="Arial, sans-serif" font-size="22" font-weight="bold">Think Before You Click</text>
                <text x="320" y="330" text-anchor="middle" fill="#B0BEC5" font-family="Arial, sans-serif" font-size="16">Respect Before You Send · Group 4</text>
                <text x="320" y="366" text-anchor="middle" fill="#90A4AE" font-family="Arial, sans-serif" font-size="12" letter-spacing="2">WEBWISE SERIES 04 · COMMTECH CAMPAIGN</text>
            </svg>
        </div>
    </section>

    <section id="references">
        <h2>References</h2>

        <p>
            <a href="https://tiaonline.org/our-work/standards/technical-standards/" target="_blank"
                rel="noopener noreferrer">
                Telecommunications Industry Association (TIA) -
                Technical Standards
            </a>
        </p>

        <p>
            <a href="https://www.technical-communication.org/technical-communication" target="_blank"
                rel="noopener noreferrer">
                Technical Communication - tekom
            </a>
        </p>
    </section>

    <footer>
        <p>CommTech Campaign | IT111 USTP Oroquieta</p>
        <p>GROUP 4 - BSIT 1D</p>
        <p>WebWise Series 04: Communicate Responsibly Online</p>
    </footer>

</body>

</html>`;

// ---------------------------------------------------------------------------
// Portal 2: Cybersafe Student Guide (Group 4 - JANOMECH)
// Matched from: Index.Html(webwise site)(1).html + Group_4_JANOMECH_Style.css
// ---------------------------------------------------------------------------

const CYBERSAFE_BANNER_URI =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 320"><rect width="600" height="320" fill="#1a1a1a"/><rect x="16" y="16" width="568" height="288" rx="8" fill="none" stroke="#3f4752" stroke-width="1.5"/><g transform="translate(244 48)"><path d="M56 4L108 26v46c0 38-22 68-52 84C26 140 4 110 4 72V26L56 4z" fill="#e2e8f0"/><path d="M56 20L94 36v36c0 29-16 52-38 66-22-14-38-37-38-66V36L56 20z" fill="#1a1a1a"/><rect x="40" y="72" width="32" height="28" rx="4" fill="#e2e8f0"/><path d="M46 72v-10a10 10 0 0 1 20 0v10" fill="none" stroke="#e2e8f0" stroke-width="5" stroke-linecap="round"/><circle cx="56" cy="86" r="3.5" fill="#1a1a1a"/></g><text x="300" y="242" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="22" font-weight="bold" letter-spacing="2">CYBERSAFE · GET SAFE ONLINE</text><text x="300" y="270" text-anchor="middle" fill="#cbd5e1" font-family="Arial, sans-serif" font-size="13">Passwords · MFA · Safe Links · Updates · Backups</text></svg>`
  );

const CYBERSAFE_CSS = `body {
  font-family: Arial, sans-serif;
  background-color: #f4f4f4;
  color: #222222;
  max-width: 800px;
  margin: 0 auto;
  padding: 40px 20px;
  line-height: 1.6;
}

h1 {
  background-color: #1a1a1a;
  color: #ffffff;
  text-align: center;
  padding: 24px;
  font-size: 2.2rem;
  border-radius: 8px;
  margin-bottom: 10px;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.tagline-box {
  text-align: center;
  font-style: italic;
  color: #555555;
  background-color: #e9ecef;
  padding: 12px;
  border-radius: 6px;
  margin-bottom: 30px;
  border-left: 4px solid #1a1a1a;
}

section {
  background-color: #ffffff;
  border: 1px solid #dcdcdc;
  border-radius: 8px;
  padding: 25px;
  margin-bottom: 25px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.02);
}

h2 {
  background-color: #e2e8f0;
  color: #1a1a1a;
  text-align: center;
  padding: 14px;
  font-size: 1.35rem;
  border-radius: 6px;
  margin-top: 0;
  margin-bottom: 15px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

h3 {
  font-size: 1.05rem;
  color: #333333;
  margin-bottom: 10px;
  font-weight: bold;
}

p {
  margin-bottom: 15px;
  color: #444444;
}

/* Class selector for lists */
.reminder-list {
  list-style-type: square;
  padding-left: 25px;
  margin-bottom: 15px;
}

.reminder-list li {
  margin-bottom: 8px;
  color: #333333;
  font-size: 0.95rem;
}

/* Image styling */
img {
  display: block;
  max-width: 100%;
  width: 500px;
  height: auto;
  max-height: 600px;
  object-fit: cover;
  border-radius: 6px;
  margin: 20px auto;
  border: 1px solid #ccc;
  padding: 4px;
  background-color: #ffffff;
}

/* Link styling */
a {
  display: inline-block;
  color: #1a1a1a;
  font-weight: bold;
  text-decoration: none;
  border-bottom: 2px solid #1a1a1a;
  padding-bottom: 2px;
  margin-top: 10px;
}

a:hover {
  opacity: 0.6;
}

/* Footer styling */
footer {
  text-align: center;
  font-size: 0.85rem;
  color: #666666;
  border-top: 1px solid #dcdcdc;
  padding-top: 20px;
  margin-top: 30px;
}`;

const CYBERSAFE_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>CYBERSAFE STUDENT GUIDE</title>
  </head>

  <body>
    <h1><b>CYBERSAFE STUDENT GUIDE</b></h1>

    <div class="tagline-box">
      <i>"Think Before You Click"<br />"Protect Before You Share"</i>
    </div>

    <section>
      <h2>STAY SAFE ONLINE</h2>
      <p>
        Student regularly use online accounts, websites, application, and digital services.
        Practicing basic cybersecurity habits helps protect personal information, devices,
        accounts, and school related data.
      </p>
    </section>

    <section>
      <h2>FIVE CYBERSECURITY REMINDERS</h2>
      <h3>Required Safety Reminders</h3>
      <ul class="reminder-list">
        <li>Use strong and unique password.</li>
        <li>Enable multi-factor aunthentication when available.</li>
        <li>Check link and message before clicking.</li>
        <li>Keep devices and application updated.</li>
        <li>Backup important files</li>
      </ul>
    </section>

    <section>
      <img src="${CYBERSAFE_BANNER_URI}" alt="Get Safe Online" />
      <p style="text-align: center;">
        <a
          href="https://www.getsafeonline.org/personal/articles/safe-internet-use/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Get Safe Online
        </a>
      </p>
    </section>

    <footer>IT111 - Introduction to Computing - Zhacary Isik Marikit</footer>
  </body>
</html>`;

// ---------------------------------------------------------------------------
// Portal 3: My First IT111 Webpage (Zhacary I. Marikit)
// Matched from: Index (1).html + style.css
// ---------------------------------------------------------------------------

const PROFILE_MONOGRAM_URI =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" rx="12" fill="#e8f5e9"/><circle cx="100" cy="100" r="68" fill="#2e7d32" stroke="#81c784" stroke-width="6"/><text x="100" y="114" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="48" font-weight="bold" letter-spacing="2">ZM</text><text x="100" y="184" text-anchor="middle" fill="#2e7d32" font-family="Arial, sans-serif" font-size="11" font-weight="bold" letter-spacing="1.5">BSIT 1D · IT111</text></svg>`
  );

const FIRST_WEBPAGE_CSS = `body {
    background-color: #e8f5e9;
    color: #1b5e20;
    font-family: Arial, sans-serif;
    margin: 0;
    padding: 20px;
    text-align: left;
}

main {
    background-color: #ffffff;
    max-width: 700px;
    margin: 30px auto;
    padding: 30px;
    border: 2px solid #a5d6a7;
    border-radius: 8px;
}

h1 {
    color: #2e7d32;
    text-align: center;
    font-size: 26px;
}

h2 {
    color: #388e3c;
    font-size: 18px;
}

h3 {
    color: #4caf50;
    font-size: 16px;
}

p {
    font-size: 14px;
    line-height: 1.5;
}

ul {
    margin: 10px 0 20px 20px;
}

li {
    font-size: 14px;
    margin-bottom: 5px;
}

/* Hyperlink styling */
a {
    color: #2e7d32;
    text-decoration: underline;
}

img {
    max-width: 100%;
    height: auto;
    border: 2px solid #81c784;
    padding: 4px;
    margin-top: 15px;
    border-radius: 4px;
}`;

const FIRST_WEBPAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>My First IT111 Webpage</title>
</head>
<body>
    <main>
        <!-- Heading Level 1 -->
        <h1>My First IT111 Webpage</h1>

        <!-- Personal and Course Information -->
        <p><strong>Name:</strong> [Zhacary I. Marikit]</p>
        <p><strong>Course and Section:</strong> [BSIT 1st year - 1D]</p>

        <!-- Heading Level 2 -->
        <h2>Introduction to IT111</h2>

        <!-- Two Paragraphs -->
        <p>Welcome to my very first webpage created for the IT111 course. This subject introduces the foundational concepts of web design, HTML structure, and how websites are built and deployed on the internet.</p>
        <p>Through this course, I am learning how to write clean code, structure content effectively, and style web pages using modern web development techniques.</p>

        <!-- Unordered List -->
        <h3>Topics Covered in IT111:</h3>
        <ul>
            <li>HTML Basics and Document Structure</li>
            <li>CSS Styling and Layouts</li>
            <li>Web Accessibility and Best Practices</li>
        </ul>

        <!-- Image with Alternative Text -->
        <h3>My Profile Picture</h3>
        <img src="${PROFILE_MONOGRAM_URI}" alt="Profile monogram for Zhacary I. Marikit" width="200">

        <!-- Hyperlink -->
        <p>You can learn more about web development resources on the <a href="https://developer.mozilla.org" target="_blank" rel="noopener noreferrer">MDN Web Docs website</a>.</p>
    </main>
</body>
</html>`;

// ---------------------------------------------------------------------------
// Extracted Text for the 5 Canonical IT111 PDF Reports / Documents
// ---------------------------------------------------------------------------

const PDF_JANOMECH_STYLE_TEXT = `Group 4 (JANOMECH) - CYBERSAFE STUDENT GUIDE
Stylesheet Reference (Group_4_JANOMECH_Style.css)
IT111 - Introduction to Computing

body
- font-family: Arial, sans-serif
- background-color: #f4f4f4
- color: #222222
- max-width: 800px
- margin: 0 auto
- padding: 40px 20px
- line-height: 1.6

h1
- background-color: #1a1a1a
- color: #ffffff
- text-align: center
- padding: 24px
- font-size: 2.2rem
- border-radius: 8px
- margin-bottom: 10px
- text-transform: uppercase
- letter-spacing: 1px

.tagline-box
- text-align: center
- font-style: italic
- color: #555555
- background-color: #e9ecef
- padding: 12px
- border-radius: 6px
- margin-bottom: 30px
- border-left: 4px solid #1a1a1a

section
- background-color: #ffffff
- border: 1px solid #dcdcdc
- border-radius: 8px
- padding: 25px
- margin-bottom: 25px
- box-shadow: 0 2px 4px rgba(0, 0, 0, 0.02)

h2
- background-color: #e2e8f0
- color: #1a1a1a
- text-align: center
- padding: 14px
- font-size: 1.35rem
- border-radius: 6px
- margin-top: 0
- margin-bottom: 15px
- text-transform: uppercase
- letter-spacing: 0.5px

h3
- font-size: 1.05rem
- color: #333333
- margin-bottom: 10px
- font-weight: bold

p
- margin-bottom: 15px
- color: #444444

.reminder-list
- list-style-type: square
- padding-left: 25px
- margin-bottom: 15px

.reminder-list li
- margin-bottom: 8px
- color: #333333
- font-size: 0.95rem

img
- display: block
- max-width: 100%
- width: 500px
- height: auto
- max-height: 600px
- object-fit: cover
- border-radius: 6px
- margin: 20px auto
- border: 1px solid #ccc
- padding: 4px
- background-color: #ffffff

a
- display: inline-block
- color: #1a1a1a
- font-weight: bold
- text-decoration: none
- border-bottom: 2px solid #1a1a1a
- padding-bottom: 2px
- margin-top: 10px

a:hover
- opacity: 0.6

footer
- text-align: center
- font-size: 0.85rem
- color: #666666
- border-top: 1px solid #dcdcdc
- padding-top: 20px
- margin-top: 30px`;

const PDF_LMS_BRIEF_TEXT = `IT111 Individual Assessment No. 2 – WEEK 2
Computing Applications Brief
NAME: Zhacary Marikit | SECTION: 1D | DATE: 09/04/2026

DIRECTION
Read about the computing application case assigned by the instructor. Complete the brief by answering only the required parts. Use short phrases, keywords, and brief explanations (1–2 sentences only). This is not an essay activity. Answers must be direct and specific.

CASE: Learning Management System
A school uses a Learning Management System to upload lessons, submit assignments, give quizzes, record scores, and communicate announcements to students.

Case Identification
- Field or industry where it is used: Education / Academia.
- Main purpose of the application: To centralize, manage, and deliver educational content, track student performance, and facilitate school communication online.

Industry Relevance
Three ways the computing application helps the industry or organization:
- Improves communication: It allows teachers to instantly broadcast announcements and send direct messages to students in one central platform.
- Reduces manual work: It automates repetitive tasks like distributing physical paper lessons, collecting printed assignments, and manual grading.
- Supports data management: It securely organizes and stores student submissions, lesson files, and digital gradebooks for easy retrieval.

Research or National Development Connection
Two areas where the computing application may contribute:
- Supports education or training: It provides accessible digital learning spaces that enhance literacy, skill development, and academic continuity nationwide.
- Improves quality of life in the community: It allows students to study from home, reducing travel costs and making education more flexible for busy families.

Computing Concepts Used in the Case
- Data: Student scores, uploaded lesson files, typed announcements, and assignment submissions.
- Input: Teachers uploading files and students typing quiz answers or clicking buttons.
- Processing: The system automatically calculating quiz scores and sorting submissions by date.
- Output: Displaying grades on a screen and generating downloadable report sheets for teachers.
- Storage: Cloud databases and cloud servers that keep user profiles, files, and grades safe.
- Network / Internet: The web connection needed for students and teachers to sync data with the platform.
- Hardware: Laptops, desktop computers, smartphones, and the remote servers running the system.
- Software: The web browser or mobile app interface of the Learning Management System itself.

Ethical or Responsible Use Concern
- Data Privacy: Since the system holds sensitive student grades and personal details, unauthorized access could expose private information to outsiders.

Final Brief Statement
The computing application is important because it helps the industry or organization by modernizing classroom workflows, reducing physical paperwork, and streamlining real-time academic tracking.

Computing may contribute to research or national development by making quality education more accessible to citizens nationwide, fostering a highly skilled future workforce.`;

const PDF_MODULE_5_TEXT = `MODULE 5 INTERACTIVE LECTURE ACTIVITY
GROUP 4: COMMUNICATION
Internet and the Web Interactive Discussion Forum

1. Topic Title
Communication

2. Short Introduction
Communication is the process of sharing information, ideas, messages, or feelings from one person or device to another. In the Internet and the Web, communication allows people to connect even when they are in different places. Examples include email, online chat, video calls, forums, social media, and shared documents. These tools are useful for education, teamwork, work, and everyday activities.

Why is communication important when using the Internet and the Web? It helps people exchange information quickly, work together, ask questions, share files, and stay connected. However, online communication should be done responsibly because messages can be misunderstood, private information can be exposed, and false information can spread easily.

3. Key Terms and Definitions
- Online Communication: The exchange of messages or information using Internet-connected devices and online services.
- Email: A digital message sent through the Internet. It is commonly used for formal and asynchronous communication.
- Chat: A form of online messaging where users can exchange messages, usually in real time.
- Video Call: A communication method that allows people to see and hear each other over the Internet.
- Forum: An online space where people post questions, ideas, and replies for discussion.
- Synchronous Communication: Communication that happens at the same time, such as a live video call or live chat.
- Asynchronous Communication: Communication that does not require people to respond at the same time, such as email or forum posts.

4. Main Discussion
Online communication has become an important part of modern life. Instead of meeting face-to-face, people can use Internet-based tools to communicate from different locations. A student can send an email to an instructor, join a video meeting with classmates, or work on a shared document with group members. These tools make communication more convenient and support faster exchange of information.

How does online communication work?
A user creates a message using a device such as a smartphone, tablet, or computer. The message is sent through an Internet connection to an online service or another user. The receiver gets the message through the same service or application. Depending on the tool, the communication may happen immediately or the receiver may respond later.

Examples of Online Communication
- Email – useful for formal messages, announcements, and sending documents.
- Chat – useful for quick questions and group conversations.
- Video Call – useful for online classes, meetings, and live discussions.
- Forum – useful for organized discussions and questions that can be answered later.
- Social Media – allows users to share information and communicate with communities.
- Shared Document – allows several people to create, edit, and comment on the same file.

Synchronous vs. Asynchronous Communication
- Synchronous Communication: Happens at the same time. Examples: video call, live chat. Useful for live or urgent discussions.
- Asynchronous Communication: Does not require a same-time response. Examples: email, forum post. Useful for records and flexible replies.

How Communication Tools Support Learning and Teamwork
Communication tools make it easier for students to work together. Group members can exchange ideas through chat, discuss lessons through video calls, and divide tasks using shared documents. Teachers can also send announcements, learning materials, and feedback online. Because communication can happen across different locations, students can continue collaborating even when they cannot meet in person.

Responsible Use of Online Communication
- Use respectful and clear language when communicating with others.
- Protect personal information such as passwords, private messages, and sensitive files.
- Choose the appropriate platform and timing for the message.
- Check information before sharing it to avoid spreading misinformation.
- Think before posting because online messages can be saved, copied, or shared.
- Respect other people's privacy and do not share their information or photos without permission.

Real-Life Application
For example, a student group may use a group chat to discuss an assignment, a video call to practice their presentation, and a shared document to prepare their final paper. The group can use synchronous communication when they need to discuss something live, while asynchronous communication can be used when members are not available at the same time.

5. Summary
Online communication allows people to exchange information using Internet-based tools. Email, chat, video calls, forums, social media, and shared documents provide different ways to communicate. Synchronous communication happens at the same time, while asynchronous communication allows people to respond later. These tools are useful for learning and teamwork, but users should communicate respectfully, protect privacy, choose proper timing, and check information before sharing it.

Class Discussion Question
Which is better for a formal request: chat or email? Why?

Prepared by: Group 4 – Communication
Module 5 Interactive Lecture Activity`;

const PDF_CYBERSAFE_GUIDE_TEXT = `CYBERSAFE STUDENT GUIDE
"Think Before You Click"
"Protect Before You Share"

STAY SAFE ONLINE
Students regularly use online accounts, websites, applications, and digital services. Practicing basic cybersecurity habits helps protect personal information, devices, accounts, and school-related data.

FIVE CYBERSECURITY REMINDERS
Required Safety Reminders
- Use strong and unique passwords.
- Enable multi-factor authentication when available.
- Check links and messages before clicking.
- Keep devices and applications updated.
- Back up important files.

SIMPLE MEANING OF EACH REMINDER
- Strong and unique password — use a different password for every account so one leak cannot open all your accounts.
- Multi-factor authentication — a second proof (like a code on your phone) even if someone steals your password.
- Check before clicking — fake links are the most common way accounts get stolen.
- Keep updated — updates fix the security holes attackers use.
- Back up files — a copy keeps your school work safe from loss, damage, or ransomware.

LEARN MORE
Get Safe Online — Safe Internet Use

IT111 – Introduction to Computing – Zhacary Isik Marikit`;

const PDF_SDG_ACTIVITY_TEXT = `IT111 — INTRODUCTION TO COMPUTING • MODULE 8 (WEEK 15–18)
Human-Centered Computing & Design Thinking
Extracting the "Real" Problem through Sense and Empathize — Activity Workbook

Group / Student Name(s): Janiel A. Abastas, Jino Redoblado, Zachary Marikit, James Boniao (Group 4)
Section: BSIT-1D
Date: 12/17/2026

Module Focus
Meaningful IT solutions begin by understanding real problems and the people affected by them. In this module, you will focus on the first two Design Thinking phases: SENSE and EMPATHIZE.

1. Design Thinking Framework for IT111
- SENSE (Extracting the "Real" Problem): Observe and notice what is happening. Main Question: What is happening?
- EMPATHIZE (Extracting the "Real" Problem): Understand the people experiencing the problem. Main Question: What is this experience like for the user?
- IDEATE (Innovating the Solution): Generate possible ways to respond. Main Question: What possible solutions could help?
- PROTOTYPE (Innovating the Solution): Create a simple version that can be explored or tested. Main Question: How can we make the idea visible or testable?

2. Intended Learning Outcomes & Culminating Workflow
At the end of this module, you should be able to identify users affected by a computing-related issue, analyze it ethically, prepare an empathy map, evaluate a simple IT idea using user-centered criteria, and present your analysis.
1. Choose an SDG Area — Select an SDG connected to a real, observable issue.
2. SENSE the Problem — Observe the setting, record facts, and separate observations from assumptions.
3. Users & Stakeholders — Identify primary users, secondary users, and other affected stakeholders.
4. Ethical Analysis — Examine privacy, security, fairness, accessibility, inclusion, consent, harm, and environment.
5. EMPATHIZE — Conduct simple interviews, conversations, or observations with permission.
6. Empathy Map — Organize findings into Says, Thinks, Does, Feels, Needs, and Pains/Difficulties.
7. Problem Statement — Write one clear, evidence-based, user-centered problem statement.
8. Simple IT Idea — Propose one preliminary IT-enabled response (no full system build required).
9. Evaluate the Idea — Check the idea using user-centered criteria and SDG alignment.
10. Present Analysis — Share your problem, evidence, empathy findings, idea, and evaluation.

3. Student Worksheet 1: SDG and Sense Problem Identification
- Selected SDG: SDG 12 — Responsible Consumption and Production
- Setting / Location: School cafeteria, covered walkways, and adjacent waste-collection stations during peak morning and lunch break periods.
- Observed Issue: Recyclable plastics, paper food containers, and biodegradable leftovers are frequently mixed inside the same waste bins despite labeled segregation stations.
- Evidence that the issue exists: During three 30-minute break observations, we counted 24 instances of mixed waste in single bins, saw students hesitate for 5 to 12 seconds before tossing items quickly, and noted utility staff manually re-sorting bins at the collection point.
- Who appears to be affected? Students buying snacks and packed meals, campus utility and maintenance personnel, school sustainability coordinators, and nearby community waste collectors.
- Area of computing impact: People / Organization / Society / Culture / Environment
- Why is the issue worth understanding? Improper segregation contaminates recyclable materials, increases manual sorting workload and exposure to unsegregated waste for utility workers, and creates avoidable waste volume.

4. Student Worksheet 2: Observation vs. Assumption
- Observed: Several students rinsed or half-emptied plastic cups and drinks before walking past the bins, then dropped cups into the general bin.
  What We Think It Might Mean: Students may be unsure whether rinsed or partially soiled plastics count as recyclable or residual waste.
  What We Still Need to Verify: Ask students directly why they chose that bin and which items cause the most confusion.
- Observed: Utility workers spent extra time separating food scraps and wet wrappers from dry recyclables at the end of break periods.
  What We Think It Might Mean: Mixed bins slow down collection rounds and increase health and sanitation risks during sorting.
  What We Still Need to Verify: Confirm with utility staff how often contamination occurs and which bin streams fail most often.
- Observed: Students holding books, trays, and phones made split-second bin choices while queues formed behind them.
  What We Think It Might Mean: Time pressure and crowded walkways may discourage reading long text labels on bins.
  What We Still Need to Verify: Check whether visual icons, clearer placement, or quick reference guides help users decide faster.

5. Student Worksheet 3: User and Stakeholder Identification
- Primary User(s): Students (and occasional campus visitors) disposing of packaging, bottles, and food waste during breaks. Affected: They make quick disposal decisions under time pressure and face unclear categories for mixed or food-soiled packaging.
- Secondary User(s): Campus utility/janitorial staff and student environmental officers who manage bins and share segregation guidance. Affected: They check bin conditions, maintain signage, respond to overflow/contamination, and coordinate proper waste handling.
- Other Stakeholder(s): School administration, local barangay/municipal waste management, and surrounding community environment. Affected: Affected by total waste volume, recycling recovery rates, sanitation conditions, and compliance with local waste rules.

6. Student Worksheet 4: Ethical Issue Analysis
- Privacy: Relevant (low risk): A simple information or lookup tool does not need names, student IDs, or personal tracking to help users classify waste.
- Security: Relevant: Even a lightweight web guide or reporting form should avoid exposed admin credentials or unvalidated public inputs that could be defaced or abused.
- Fairness: Relevant: Solutions should not blame individual students or utility workers unfairly for system-wide labeling or bin-placement gaps.
- Accessibility: Highly relevant: Many students use older smartphones, low mobile data, or rely on quick visual cues; text-heavy or data-heavy pages would fail in crowded areas.
- Inclusion: Relevant: Users with varying familiarity with local waste rules or visual clarity needs must still find clear, easy-to-read guidance without jargon.
- Consent: Relevant: During Sense and Empathize, participants must be asked permission before brief interviews or notes, and responses must stay anonymous.
- Possible Harm: Relevant: Misleading classification advice could increase contamination, and shaming people publicly over mistakes causes unnecessary embarrassment.
- Environmental Responsibility: Core to the issue: Any digital idea should consume minimal energy and data rather than adding unnecessary hardware or heavy processing.

7. Student Worksheet 5: Empathy Map
- SAYS: "Sometimes I am not sure if a plastic cup with a little drink left goes in recyclables or trash." / "When the bell is about to ring, I just throw it in fast so I am not late."
- THINKS: "I want to do the right thing, but I do not want to hold up the line or guess wrong." / "Utility staff probably have a hard time fixing mixed bags later."
- DOES: Pauses briefly in front of bins, looks at packaging or bin tops, sometimes chooses the nearest open bin when carrying books or trays, or asks a classmate nearby.
- FEELS: Mildly rushed, uncertain or hesitant on ambiguous items, and occasionally guilty when unsure if the choice was right.
- NEEDS: Fast, unambiguous examples of common local items (especially tricky food/drink containers) and clear bin cues that work in seconds.
- PAINS / DIFFICULTIES: Ambiguous packaging (e.g., coated paper, dirty plastics), time crunch between classes, inconsistent bin setups, and extra sorting labor for staff.

8. Student Worksheet 6: User-Centered Problem Statement
Students disposing of snacks and meal packaging during busy break periods experience difficulty choosing the correct waste bin because ambiguous item rules and rushed transitions make quick classification unclear without clear, immediate examples. This affects waste segregation accuracy on campus and increases manual sorting work for utility personnel.

9. Student Worksheet 7: Simple IT Idea & User-Centered Evaluation
- Proposed IT Idea: Quick-Scan Campus Waste Guide
- Short Description: A lightweight, mobile-friendly web lookup page with a searchable/tappable common-items list and clear "Where Does It Go?" visual examples, paired with physical bin labels so users can check rules in seconds.
- Evidence from Sense / Empathize: Observations showed hesitation at bins during busy breaks and mixed waste in single bins, while student feedback highlighted uncertainty over tricky items like drink cups and time pressure before class.
- Relevance: Yes — Directly addresses confusion over which bin to use for common campus items observed during break periods.
- User Need: Yes — Responds to users' need for fast, clear guidance on ambiguous packaging without slowing down during busy breaks.
- Usability: Yes — Uses simple categories, short labels, and clear examples that a student can check in a few seconds.
- Accessibility: Partly — Works on basic mobile browsers with light data, though users without a phone or signal still need physical bin cues alongside it.
- Inclusivity: Yes — Plain language and visual item examples support first-time visitors, newcomers, and users with varying familiarity with waste rules.
- Ethics: Yes — Requires no personal data or user shaming, respects privacy, and avoids heavy environmental resource use.
- Feasibility: Yes — Can be built as a simple static information page with curated campus item examples without complex backend infrastructure.
- SDG Contribution: Yes — Supports SDG 12 by helping reduce cross-contamination and improving cleaner separation of recyclables and waste.

10. Final Presentation Guide & Assessment Rubric (50 Points)
Presentation Checklist: Cover your selected SDG and setting, observed issue and evidence, primary users and stakeholders, ethical considerations, Empathize findings and Empathy Map highlights, final problem statement, simple IT idea, evaluation results, and key lessons on designing with empathy.
- Sense & Problem Evidence: 10 pts
- Users & Ethical Analysis: 10 pts
- Empathy Work: 12 pts
- Problem Statement & IT Idea: 8 pts
- User-Centered Evaluation: 5 pts
- Presentation & Team Understanding: 5 pts

11. Learning Check
1. Why should IT professionals understand the impact of computing on people and society? Technology shapes daily routines, access, fairness, and the environment; understanding real human and social effects helps IT professionals create useful solutions and avoid unintended harm.
2. What is the difference between an observation and an assumption? An observation is what you actually see, hear, or count in a real setting, whereas an assumption is an interpretation or guess that still needs evidence to verify.
3. What is the main purpose of the Sense phase? To observe real situations, gather factual evidence of difficulties, identify who is affected, and connect the issue to impact areas and an SDG before solving.
4. What is the main purpose of the Empathize phase? To learn directly from affected people—through observation or short conversations—about their actual experiences, feelings, barriers, and needs rather than guessing.
5. Why should an empathy map be based on actual information from users? Basing the map on real observations and user statements keeps decisions grounded in evidence and prevents building solutions around designer assumptions.
6. Who are primary users, secondary users, and stakeholders? Primary users directly interact with the solution; secondary users support it, use it occasionally, or receive information from it; other stakeholders are affected by its outcomes or context even without direct use.
7. Why should privacy, accessibility, fairness, and possible harm be considered before proposing an IT solution? Checking these early protects user dignity and data, prevents excluding people with different devices or skills, avoids unfair burdens, and reduces potential harm.
8. What makes a problem statement user-centered? It clearly names the affected user group, the specific difficulty in context, the evidence-backed barrier or need, and the consequence—without prescribing a specific technology first.
9. Why is a simple solution based on real user needs sometimes better than an advanced solution based on assumptions? A simple, evidence-backed idea directly addresses actual barriers with fewer moving parts, lower cost, and higher usability, whereas an advanced idea built on assumptions may solve the wrong problem.
10. How can an IT idea contribute to an SDG while still remaining focused on the user? By helping users overcome a real everyday barrier—such as providing clear, fast guidance on waste sorting—in a way that is practical and accessible for them while advancing the goal (such as SDG 12).`;

// ---------------------------------------------------------------------------
// Canonical IT111 Built-in Files (3 Combined Portals + 5 PDF Reports)
// ---------------------------------------------------------------------------

const COMMTECH_COMBINED = combinePortalHtml(COMMTECH_HTML, COMMTECH_CSS);
const CYBERSAFE_COMBINED = combinePortalHtml(CYBERSAFE_HTML, CYBERSAFE_CSS);
const FIRST_WEBPAGE_COMBINED = combinePortalHtml(FIRST_WEBPAGE_HTML, FIRST_WEBPAGE_CSS);

export const IT111_BUILT_IN_FILES: WorkspaceFile[] = [
  {
    id: 211,
    file_name: 'CommTech_Campaign.html',
    file_type: 'web',
    language: 'html',
    subject: 'IT111',
    file_size: byteLength(COMMTECH_COMBINED),
    mime_type: 'text/html',
    source_device: 'Built-in Portal',
    isBuiltIn: true,
    isPortal: true,
    portalTitle: 'CommTech Campaign',
    portalSubtitle: 'Group 4 · BSIT 1D · WebWise Series 04',
    portalDescription:
      'IT communication campaign website covering netiquette, dos and don’ts, core principles, and responsible online communication.',
    linkedCssName: 'style (1).css',
    content: COMMTECH_COMBINED,
    created_at: '2026-09-18T08:00:00.000Z',
    updated_at: '2026-09-18T08:00:00.000Z',
  },
  {
    id: 212,
    file_name: 'Cybersafe_Student_Guide.html',
    file_type: 'web',
    language: 'html',
    subject: 'IT111',
    file_size: byteLength(CYBERSAFE_COMBINED),
    mime_type: 'text/html',
    source_device: 'Built-in Portal',
    isBuiltIn: true,
    isPortal: true,
    portalTitle: 'Cybersafe Student Guide',
    portalSubtitle: 'Group 4 · JANOMECH · WebWise Site',
    portalDescription:
      'Student cybersecurity guide pairing the WebWise page with Group 4 JANOMECH styling and five essential safety reminders.',
    linkedCssName: 'Group_4_JANOMECH_Style.css',
    content: CYBERSAFE_COMBINED,
    created_at: '2026-09-14T08:00:00.000Z',
    updated_at: '2026-09-14T08:00:00.000Z',
  },
  {
    id: 213,
    file_name: 'My_First_IT111_Webpage.html',
    file_type: 'web',
    language: 'html',
    subject: 'IT111',
    file_size: byteLength(FIRST_WEBPAGE_COMBINED),
    mime_type: 'text/html',
    source_device: 'Built-in Portal',
    isBuiltIn: true,
    isPortal: true,
    portalTitle: 'My First IT111 Webpage',
    portalSubtitle: 'Zhacary I. Marikit · BSIT 1D',
    portalDescription:
      'Introductory IT111 webpage combining Index (1).html and style.css with HTML basics, course topics, and MDN resources.',
    linkedCssName: 'style.css',
    content: FIRST_WEBPAGE_COMBINED,
    created_at: '2026-09-10T08:00:00.000Z',
    updated_at: '2026-09-10T08:00:00.000Z',
  },
  {
    id: 214,
    file_name: 'Group_4_JANOMECH_Style.pdf',
    file_type: 'pdf',
    language: 'plaintext',
    subject: 'IT111',
    file_size: 99302,
    mime_type: 'application/pdf',
    source_device: 'Built-in Attachment',
    isBuiltIn: true,
    assetUrl: janomechPdfUrl,
    content: PDF_JANOMECH_STYLE_TEXT,
    created_at: '2026-09-14T07:50:00.000Z',
    updated_at: '2026-09-14T07:50:00.000Z',
  },
  {
    id: 215,
    file_name: 'IT111_Assessment_2_LMS_Brief.pdf',
    file_type: 'pdf',
    language: 'plaintext',
    subject: 'IT111',
    file_size: 64008,
    mime_type: 'application/pdf',
    source_device: 'Built-in Attachment',
    isBuiltIn: true,
    assetUrl: lmsBriefPdfUrl,
    content: PDF_LMS_BRIEF_TEXT,
    created_at: '2026-09-04T08:00:00.000Z',
    updated_at: '2026-09-04T08:00:00.000Z',
  },
  {
    id: 216,
    file_name: 'Module_5_Group_4_Communication.pdf',
    file_type: 'pdf',
    language: 'plaintext',
    subject: 'IT111',
    file_size: 148735,
    mime_type: 'application/pdf',
    source_device: 'Built-in Attachment',
    isBuiltIn: true,
    assetUrl: module5PdfUrl,
    content: PDF_MODULE_5_TEXT,
    created_at: '2026-09-16T08:00:00.000Z',
    updated_at: '2026-09-16T08:00:00.000Z',
  },
  {
    id: 217,
    file_name: 'Cybersafe_Student_Guide.pdf',
    file_type: 'pdf',
    language: 'plaintext',
    subject: 'IT111',
    file_size: 61972,
    mime_type: 'application/pdf',
    source_device: 'Built-in Attachment',
    isBuiltIn: true,
    assetUrl: cybersafePdfUrl,
    content: PDF_CYBERSAFE_GUIDE_TEXT,
    created_at: '2026-09-14T07:45:00.000Z',
    updated_at: '2026-09-14T07:45:00.000Z',
  },
  {
    id: 218,
    file_name: 'Group_4_SDG_Activity.pdf',
    file_type: 'pdf',
    language: 'plaintext',
    subject: 'IT111',
    file_size: 233344,
    mime_type: 'application/pdf',
    source_device: 'Built-in Attachment',
    isBuiltIn: true,
    isReadOnly: true,
    assetUrl: sdgActivityPdfUrl,
    content: PDF_SDG_ACTIVITY_TEXT,
    created_at: '2026-12-17T08:00:00.000Z',
    updated_at: '2026-12-17T08:00:00.000Z',
  },
];

export const LEGACY_IT111_IDS = new Set<number>([201, 202, 203, 204, 205, 206, 207, 208]);

export const LEGACY_IT111_NAMES = new Set<string>([
  'cybersafe_style.pdf',
  'webwise_style.css',
  'webwise_iot.html',
  'module_5_communication.md',
  'cybersafe_student_guide_website.html',
]);

export function ensureCoreSubjects(rawSubjects: Subject[]): Subject[] {
  const input = Array.isArray(rawSubjects) ? rawSubjects : [];
  const usedIds = new Set<number>();
  const seenKeys = new Set<string>();
  const list: Subject[] = [];

  const isCoreMatch = (s: Subject, code: 'it111' | 'it112') =>
    (s.subject_name || '').trim().toLowerCase() === code ||
    (s.subject_code || '').trim().toLowerCase().replace(/\s+/g, '') === code;

  let maxId = input.reduce(
    (max, s) =>
      s && typeof s.id === 'number' && Number.isFinite(s.id) && s.id > max ? Math.floor(s.id) : max,
    0
  );
  const allocateId = (preferred?: number): number => {
    if (
      typeof preferred === 'number' &&
      Number.isFinite(preferred) &&
      preferred > 0 &&
      Number.isInteger(preferred) &&
      !usedIds.has(preferred)
    ) {
      usedIds.add(preferred);
      if (preferred > maxId) maxId = preferred;
      return preferred;
    }
    maxId += 1;
    while (usedIds.has(maxId)) {
      maxId += 1;
    }
    usedIds.add(maxId);
    return maxId;
  };

  for (const s of input) {
    if (!s || typeof s !== 'object') continue;
    const dedupeKey = isCoreMatch(s, 'it111')
      ? 'core:it111'
      : isCoreMatch(s, 'it112')
      ? 'core:it112'
      : `name:${(s.subject_name || '').trim().toLowerCase()}`;
    if (!s.subject_name || seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    const id = allocateId(s.id);
    list.push(id === s.id ? s : { ...s, id });
  }

  if (!seenKeys.has('core:it112')) {
    list.unshift({
      id: allocateId(2),
      subject_code: 'IT 112',
      subject_name: 'IT112',
      semester: '1st Semester 2026-2027',
      instructor: 'Department Faculty',
    });
  }
  if (!seenKeys.has('core:it111')) {
    list.unshift({
      id: allocateId(1),
      subject_code: 'IT 111',
      subject_name: 'IT111',
      semester: '1st Semester 2026-2027',
      instructor: 'Department Faculty',
    });
  }
  return list;
}

export function reconcileBuiltInFiles(
  rawFiles: WorkspaceFile[],
  it112BuiltIns: WorkspaceFile[],
  deletedBuiltInIds: number[] = [],
  extraLockedBuiltIns: WorkspaceFile[] = []
): { files: WorkspaceFile[]; changed: boolean } {
  const input = Array.isArray(rawFiles) ? rawFiles : [];
  const allLockedBuiltIns = [...IT111_BUILT_IN_FILES, ...extraLockedBuiltIns];
  const lockedIds = new Set<number>(allLockedBuiltIns.map((f) => f.id));
  const deletedSet = new Set(
    Array.isArray(deletedBuiltInIds)
      ? deletedBuiltInIds.filter(
          (id) => typeof id === 'number' && Number.isFinite(id) && !lockedIds.has(id)
        )
      : []
  );
  const canonicalBuiltIns = [...allLockedBuiltIns, ...it112BuiltIns];
  const canonicalById = new Map<number, WorkspaceFile>(
    canonicalBuiltIns.map((f) => [f.id, f])
  );
  const canonicalIt111Names = new Set(
    IT111_BUILT_IN_FILES.map((f) => f.file_name.toLowerCase())
  );
  const canonicalExtraLockedNames = new Set(
    extraLockedBuiltIns.map((f) => `${f.subject.toLowerCase()}::${f.file_name.toLowerCase()}`)
  );

  let changed = false;
  const existingBuiltInById = new Map<number, WorkspaceFile>();
  const seenUserIds = new Set<number>(canonicalById.keys());
  let maxFileId = input.reduce(
    (max, f) =>
      f && typeof f.id === 'number' && Number.isFinite(f.id) && f.id > max ? Math.floor(f.id) : max,
    1000
  );
  const userFiles: WorkspaceFile[] = [];

  for (const file of input) {
    if (!file || typeof file.id !== 'number') {
      changed = true;
      continue;
    }
    if (LEGACY_IT111_IDS.has(file.id)) {
      changed = true;
      continue;
    }
    const lowerName = (file.file_name || '').toLowerCase();
    const inCourseFolder = file.subject === 'IT111' || file.subject === 'IT112';
    if (
      inCourseFolder &&
      LEGACY_IT111_NAMES.has(lowerName) &&
      (file.isBuiltIn ||
        file.source_device === 'Built-in Attachment' ||
        file.source_device === 'Built-in System' ||
        file.id < 1000)
    ) {
      changed = true;
      continue;
    }
    if (
      !canonicalById.has(file.id) &&
      inCourseFolder &&
      canonicalIt111Names.has(lowerName) &&
      (file.isBuiltIn || file.source_device === 'Built-in Attachment' || file.id < 1000)
    ) {
      changed = true;
      continue;
    }
    if (
      !canonicalById.has(file.id) &&
      canonicalExtraLockedNames.has(`${(file.subject || '').toLowerCase()}::${lowerName}`) &&
      (file.isBuiltIn || file.isReadOnly || file.source_device === 'Built-in Activity' || file.id < 1000)
    ) {
      changed = true;
      continue;
    }

    if (canonicalById.has(file.id)) {
      if (deletedSet.has(file.id)) {
        changed = true;
        continue;
      }
      if (!existingBuiltInById.has(file.id)) {
        existingBuiltInById.set(file.id, file);
      } else {
        changed = true;
      }
    } else {
      if (seenUserIds.has(file.id)) {
        maxFileId += 1;
        while (seenUserIds.has(maxFileId)) maxFileId += 1;
        seenUserIds.add(maxFileId);
        userFiles.push({ ...file, id: maxFileId });
        changed = true;
      } else {
        seenUserIds.add(file.id);
        userFiles.push(file);
      }
    }
  }

  const hydratedBuiltIns: WorkspaceFile[] = canonicalBuiltIns
    .filter((canonical) => !deletedSet.has(canonical.id))
    .map((canonical) => {
      const isLocked = lockedIds.has(canonical.id);
      const isReadOnly = Boolean(isLocked && canonical.isReadOnly);
      const existing = existingBuiltInById.get(canonical.id);
      if (!existing) {
        changed = true;
        return { ...canonical, isBuiltIn: isLocked, ...(isReadOnly ? { isReadOnly: true } : {}) };
      }

      if (isReadOnly) {
        const mergedReadOnly: WorkspaceFile = {
          ...canonical,
          isBuiltIn: true,
          isReadOnly: true,
        };
        if (
          existing.file_name !== mergedReadOnly.file_name ||
          existing.content !== mergedReadOnly.content ||
          existing.subject !== mergedReadOnly.subject ||
          existing.file_type !== mergedReadOnly.file_type ||
          existing.language !== mergedReadOnly.language ||
          existing.file_size !== mergedReadOnly.file_size ||
          existing.mime_type !== mergedReadOnly.mime_type ||
          existing.assetUrl !== mergedReadOnly.assetUrl ||
          !existing.isBuiltIn ||
          !existing.isReadOnly
        ) {
          changed = true;
        }
        return mergedReadOnly;
      }

      const preservedContent =
        typeof existing.content === 'string' && existing.content.trim().length > 0
          ? existing.content
          : canonical.content;

      const merged: WorkspaceFile = {
        ...canonical,
        file_name: existing.file_name || canonical.file_name,
        content: preservedContent,
        file_size:
          canonical.assetUrl && !preservedContent.startsWith('data:')
            ? canonical.file_size
            : existing.file_size || canonical.file_size,
        created_at: existing.created_at || canonical.created_at,
        updated_at: existing.updated_at || canonical.updated_at,
        // Keep submitted locked files in their built-in folder; keep generated IT112 starter files unlocked and movable
        isBuiltIn: isLocked,
        isReadOnly: false,
        subject: isLocked ? canonical.subject : existing.subject || canonical.subject,
        file_type: canonical.file_type,
        language: canonical.language,
        mime_type: canonical.mime_type,
        assetUrl: canonical.assetUrl,
        isPortal: canonical.isPortal,
        portalTitle: canonical.portalTitle,
        portalSubtitle: canonical.portalSubtitle,
        portalDescription: canonical.portalDescription,
        linkedCssName: canonical.linkedCssName,
      };

      if (
        existing.subject !== merged.subject ||
        Boolean(existing.isBuiltIn) !== isLocked ||
        Boolean(existing.isReadOnly) !== false ||
        existing.assetUrl !== merged.assetUrl ||
        existing.isPortal !== merged.isPortal ||
        existing.portalTitle !== merged.portalTitle ||
        existing.content !== merged.content ||
        existing.file_size !== merged.file_size
      ) {
        changed = true;
      }

      return merged;
    });

  // Preserve non-built-in user files plus freshly hydrated locked & starter built-in files
  const files = [...userFiles, ...hydratedBuiltIns];
  if (files.length !== input.length) {
    changed = true;
  }
  return { files, changed };
}
