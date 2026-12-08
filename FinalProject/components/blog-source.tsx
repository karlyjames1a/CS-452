import { blogSourceUrl } from '../lib/blog-source';
export function BlogSourceField({ value }: { value?: string | null }) {
  return <label>Blog source link (optional)<input key={value ?? ''} type="url" name="source_url" defaultValue={value ?? ''} maxLength={2048} placeholder="https://blog.example.com/article" /><small className="muted">Keep the article that inspired this place. Only the link is saved.</small></label>;
}
export function BlogSourceLink({ url }: { url?: string | null }) {
  let safe: string | null;
  try { safe = blogSourceUrl(url); } catch { return null; }
  return safe ? <a href={safe} target="_blank" rel="noopener noreferrer">Read original blog ↗</a> : null;
}
