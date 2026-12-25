export function renderCopy(text?: string) {
  return text?.split(/(\[[^\]]+\]\([^)]*\)|\*\*[^*]+\*\*)/g).map((part, i) => {
    const link = part.match(/^\[([^\]]+)\]\(((?:\/|#|https?:\/\/|mailto:)[^)]*)\)$/);
    if (link) return <a key={i} href={link[2]}>{link[1]}</a>;
    return part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2,-2)}</strong> : part;
  });
}
