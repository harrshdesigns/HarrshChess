import { useEffect } from 'react';
import { incoming, listen, outgoing } from '../lib/friends';
import { playSound } from '../lib/sounds';

const SAID = {
  calling: 'Waiting for them to answer. Ask them to open the app.',
  accepted: 'accepted your challenge.',
  declined: 'declined your challenge.',
  busy: 'is answering another challenge.',
  unreachable: 'did not answer. They need the app open with challenges on.',
};

/** A challenge coming in, or the state of the one sent out. Shown over any page. */
export function ChallengeNotice() {
  const asked = incoming.use();
  const sent = outgoing.use();
  useEffect(listen, []);
  useEffect(() => {
    if (asked) playSound('start');
  }, [asked?.room]);
  // "Accepted" has nothing left to say after a moment.
  useEffect(() => {
    if (sent?.state !== 'accepted') return;
    const timer = setTimeout(sent.cancel, 3000);
    return () => clearTimeout(timer);
  }, [sent?.state]);

  return (
    <>
      {asked && (
        <div className="welcome">
          <div className="card" role="alertdialog" aria-label="Challenge">
            <h2><span translate="no">{asked.from.name}</span> challenges you</h2>
            <p>Time: {asked.clock}. Accepting leaves the page you are on.</p>
            <div className="row spread">
              <button className="decline-challenge" onClick={() => asked.answer('decline')}>Decline</button>
              <button className="primary" onClick={() => asked.answer('accept')}>Accept</button>
            </div>
          </div>
        </div>
      )}
      {/* The game screen of the challenge has its own cancel button. */}
      {sent && !(sent.state === 'calling' && location.hash.includes(sent.room)) && (
        <p className="update-notice challenge-status" role="status">
          <span><b translate="no">{sent.name}</b> {sent.state === 'calling' ? `· ${SAID.calling}` : SAID[sent.state]}</span>
          <button onClick={sent.cancel}>{sent.state === 'calling' ? 'Cancel' : 'OK'}</button>
        </p>
      )}
    </>
  );
}
