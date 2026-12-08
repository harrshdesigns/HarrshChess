import type { Title } from '../../../shared/protocol';
import { cards } from '../lib/profiles';

export function TitleTag({ title }: { title?: Title | null }) {
  return title ? <span className="title-tag">{title}</span> : null;
}

/** A profile's picture, or the first letter of the name. */
export function ProfileFace({ name, size = 40, tone = '' }: { name: string; size?: number; tone?: string }) {
  const card = cards.use()[name];
  const style = { width: size, height: size, fontSize: size * (card?.face ? 0.62 : 0.48) };
  if (!card?.face && !card?.colour) {
    return <span className={`face initial ${tone}`} style={style} aria-hidden="true">{name.trim().charAt(0).toUpperCase() || '?'}</span>;
  }
  return (
    <span className="face" style={{ ...style, background: card.colour ?? '#4b4845', color: '#fff' }} aria-hidden="true">
      {card.face ?? name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
