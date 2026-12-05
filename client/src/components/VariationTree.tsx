import { useEffect, useRef } from 'react';
import { CLASS_INFO } from '../../../shared/analysisConfig';
import { readComments, type Tree, type TreeNode } from '../../../shared/pgn';
import type { Review } from '../engine/review';
import { plyLabel } from './MoveList';

const NAG: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' };

export function VariationTree({ tree, initialFen, current, review, onSelect }: {
  tree: Tree;
  initialFen: string;
  current: TreeNode | undefined;
  review: Review | null;
  onSelect: (path: TreeNode[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = box.current?.querySelector<HTMLElement>('.current');
    if (box.current && element) box.current.scrollTop = Math.max(0, element.offsetTop - box.current.offsetTop - box.current.clientHeight / 2);
  }, [current]);

  const move = (node: TreeNode, path: TreeNode[], ply: number, forceNumber: boolean, onMainline: boolean) => {
    const { number, color } = plyLabel(initialFen, ply);
    const comment = readComments(node.data);
    const kind = onMainline ? review?.moves[ply]?.kind : undefined;
    const marked = kind === 'inaccuracy' || kind === 'mistake' || kind === 'blunder';
    return (
      <span key={`m${ply}`} className="move-item">
        {(color === 'white' || forceNumber) && <em>{number}{color === 'white' ? '.' : '…'}</em>}
        <button className={`move${node === current ? ' current' : ''}`} onClick={() => onSelect(path)}>
          {node.data.san}
          {node.data.nags?.map(n => NAG[n] ?? '').join('')}
          {marked && <span style={{ color: CLASS_INFO[kind].color }}>{CLASS_INFO[kind].glyph}</span>}
        </button>
        {comment.text && <span className="comment">{comment.text}</span>}
      </span>
    );
  };

  /** Renders the moves that follow `parent`: its first child inline, other children as side lines. */
  const follow = (parent: Tree, path: TreeNode[], ply: number, forceNumber: boolean, onMainline: boolean): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    let node = parent;
    let trail = path;
    let force = forceNumber;
    while (node.children.length) {
      const [main, ...others] = node.children as [TreeNode, ...TreeNode[]];
      const mainPath = [...trail, main];
      out.push(move(main, mainPath, ply, force, onMainline));
      force = !!readComments(main.data).text || others.length > 0;
      others.forEach((other, i) => {
        const otherPath = [...trail, other];
        out.push(
          <div key={`v${ply}-${i}`} className="variation">
            {move(other, otherPath, ply, true, false)}
            {follow(other, otherPath, ply + 1, false, false)}
          </div>,
        );
      });
      node = main;
      trail = mainPath;
      ply++;
    }
    return out;
  };

  return (
    <div className="moves">
      <div className="move-flow tree" ref={box}>
        {tree.children.length ? follow(tree, [], 0, true, true) : <span className="muted">Make a move on the board, or load a game.</span>}
      </div>
    </div>
  );
}
