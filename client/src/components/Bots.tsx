import type { Color } from 'chessops/types';
import { BOT_GROUPS, type Bot } from '../../../shared/bots';

export function BotFace({ bot, size = 40 }: { bot: Bot; size?: number }) {
  return (
    <span className="face" style={{ width: size, height: size, fontSize: size * 0.6, background: bot.colour }} aria-hidden="true">
      {bot.face}
    </span>
  );
}

/** The chosen bot with what it is saying. */
export function BotTalk({ bot, text }: { bot: Bot; text: string }) {
  return (
    <div className="bot-talk">
      <BotFace bot={bot} size={64} />
      <div>
        <strong>{bot.name} <span className="rating">({bot.elo})</span></strong>
        <p className="bubble">{text}</p>
      </div>
    </div>
  );
}

export function BotList({ value, onChange, beaten }: { value: string; onChange: (id: string) => void; beaten?: Set<string> }) {
  return (
    <div className="bot-list">
      {BOT_GROUPS.map(group => (
        <fieldset key={group.title}>
          <legend>{group.title}</legend>
          <div className="bot-grid">
            {group.bots.map(bot => (
              <button
                key={bot.id}
                type="button"
                className={`bot${bot.id === value ? ' active' : ''}`}
                aria-pressed={bot.id === value}
                aria-label={`${bot.name}, rated ${bot.elo}${beaten?.has(bot.id) ? ', beaten' : ''}`}
                title={`${bot.name} (${bot.elo})`}
                onClick={() => onChange(bot.id)}
              >
                <BotFace bot={bot} size={42} />
                <span>{bot.elo}</span>
                {beaten?.has(bot.id) && <i className="crown" aria-hidden="true">👑</i>}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

export function ColourChoice({ value, onChange }: { value: Color | 'random'; onChange: (v: Color | 'random') => void }) {
  return (
    <div className="colour-choice" role="group" aria-label="I play">
      {([['white', 'White', '/pieces/cburnett/wK.svg'], ['random', 'Random', ''], ['black', 'Black', '/pieces/cburnett/bK.svg']] as const).map(([id, label, image]) => (
        <button key={id} type="button" className={value === id ? 'active' : ''} aria-pressed={value === id} aria-label={label} title={label} onClick={() => onChange(id)}>
          {image ? <img src={image} alt="" /> : <b>?</b>}
        </button>
      ))}
    </div>
  );
}
