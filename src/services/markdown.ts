// A small, safe Markdown subset for descriptions: HTML is escaped first, no images, links only http(s).
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function inline(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![*\w])\*([^*\s][^*]*)\*(?!\*)/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
}

export function renderSafe(markdown: string): string {
  const html: string[] = []
  let list = false
  const close = () => {
    if (list) html.push('</ul>')
    list = false
  }
  for (const line of markdown.split(/\r?\n/)) {
    const item = /^\s*[-*]\s+(.*)$/.exec(line)
    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    if (item) {
      if (!list) html.push('<ul>')
      list = true
      html.push(`<li>${inline(item[1])}</li>`)
      continue
    }
    close()
    if (heading) html.push(`<h${heading[1].length + 2}>${inline(heading[2])}</h${heading[1].length + 2}>`)
    else if (line.trim()) html.push(`<p>${inline(line)}</p>`)
  }
  close()
  return html.join('')
}
