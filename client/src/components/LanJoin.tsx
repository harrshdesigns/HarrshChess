import { useState } from 'react';
import { lanUrl } from '../../../shared/lan';
import { readLocal, writeLocal } from '../lib/store';

/** In the Android app: open the game a PC on this Wi-Fi is serving. */
export function LanJoin() {
  const [address, setAddress] = useState(() => readLocal('lanchess:pc', ''));
  const [error, setError] = useState('');
  return (
    <form
      className="card"
      onSubmit={e => {
        e.preventDefault();
        const url = lanUrl(address);
        if (!url) return setError('Type the address the PC shows, such as 192.168.1.10');
        writeLocal('lanchess:pc', address);
        location.href = url;
      }}
    >
      <h2>Play on a PC on this Wi-Fi</h2>
      <label>
        The PC’s address
        <input value={address} inputMode="decimal" placeholder="192.168.1.10" onChange={e => setAddress(e.target.value)} />
      </label>
      <button className="primary">Open the PC’s game</button>
      {error && <p className="warn" role="alert">{error}</p>}
    </form>
  );
}
