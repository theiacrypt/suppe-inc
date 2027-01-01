import fs from 'node:fs';
import path from 'node:path';
import type { DomainId, SkillNodeData, TabId, TreeData } from '../src/types/game';

const DATA_DIR = path.resolve('src/data');
const TABS: TabId[] = ['rezept', 'infrastruktur', 'specials'];

const HEX_DIRS: Array<[number, number]> = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

function hexDist(q1: number, r1: number, q2: number, r2: number): number {
  const dq = q1 - q2;
  const dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

function axialToXY(q: number, r: number): [number, number] {
  return [q + r * 0.5, (r * Math.sqrt(3)) / 2];
}

function orient(a: [number, number], b: [number, number], c: [number, number]): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function segmentsCross(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number]
): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return (
    ((o1 > 1e-6 && o2 < -1e-6) || (o1 < -1e-6 && o2 > 1e-6)) &&
    ((o3 > 1e-6 && o4 < -1e-6) || (o3 < -1e-6 && o4 > 1e-6))
  );
}

function pointOnSegmentInterior(
  p: [number, number],
  a: [number, number],
  b: [number, number]
): boolean {
  const cross = Math.abs(orient(a, b, p));
  if (cross > 1e-5) return false;
  const dot = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
  const lenSq = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  return dot > 1e-5 && dot < lenSq - 1e-5;
}

function unitHexDir(dq: number, dr: number): [number, number] {
  // Exact neighbor direction when dist === 1; otherwise closest of the 6 hex directions
  if (hexDist(0, 0, dq, dr) === 1) return [dq, dr];
  const [tx, ty] = axialToXY(dq, dr);
  let best = HEX_DIRS[0];
  let bestDot = -Infinity;
  for (const dir of HEX_DIRS) {
    const [dx, dy] = axialToXY(dir[0], dir[1]);
    const dot = (dx * tx + dy * ty) / (Math.hypot(dx, dy) || 1);
    if (dot > bestDot) {
      bestDot = dot;
      best = dir;
    }
  }
  return best;
}

interface Edge {
  from: SkillNodeData;
  to: SkillNodeData;
}

function collectEdges(nodes: SkillNodeData[]): Edge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges: Edge[] = [];
  for (const n of nodes) {
    for (const p of [...(n.prereq ?? []), ...(n.unlockAnyOf ?? [])]) {
      const pn = byId.get(p);
      if (pn) edges.push({ from: pn, to: n });
    }
  }
  return edges;
}

function countCrossingsAndOverlaps(nodes: SkillNodeData[], edges: Edge[]): number {
  const posKey = new Set<string>();
  for (const n of nodes) {
    const k = `${n.q},${n.r}`;
    if (posKey.has(k)) return 99999; // collision!
    posKey.add(k);
  }

  let issues = 0;
  for (let i = 0; i < edges.length; i++) {
    const e1 = edges[i];
    const p1 = axialToXY(e1.from.q, e1.from.r);
    const p2 = axialToXY(e1.to.q, e1.to.r);
    // Avoid passing directly through an unrelated node
    for (const n of nodes) {
      if (n.id === e1.from.id || n.id === e1.to.id) continue;
      if (pointOnSegmentInterior(axialToXY(n.q, n.r), p1, p2)) {
        issues += 1;
      }
    }
    for (let j = i + 1; j < edges.length; j++) {
      const e2 = edges[j];
      if (
        e1.from.id === e2.from.id ||
        e1.from.id === e2.to.id ||
        e1.to.id === e2.from.id ||
        e1.to.id === e2.to.id
      ) {
        continue;
      }
      if (
        segmentsCross(
          p1,
          p2,
          axialToXY(e2.from.q, e2.from.r),
          axialToXY(e2.to.q, e2.to.r)
        )
      ) {
        issues += 1;
      }
    }
  }
  return issues;
}

function checkMaxEdgeDist(edges: Edge[]): number {
  let maxD = 0;
  for (const e of edges) {
    const d = hexDist(e.from.q, e.from.r, e.to.q, e.to.r);
    if (d > maxD) maxD = d;
  }
  return maxD;
}

/**
 * Airy Plague Inc.-style radial cluster separation:
 * Starting from the verified planar (0-crossing) v4.0 embedding, push each outer
 * domain island and each primary gastro branch outward by 1 axial step in its
 * natural direction — creating clean breathing space (hexDist === 2 ONLY on
 * cross-cluster/branch connectors, hexDist === 1 inside every cluster) while
 * strictly preserving 0 collisions, 0 node-on-edge overlaps, and 0 crossings.
 */
function airyExpandTree(tree: TreeData): {
  tree: TreeData;
  crossings: number;
  maxDist: number;
  stretched: number;
  clusterDistMin: number;
} {
  const nodes: SkillNodeData[] = tree.nodes.map((n) => ({ ...n }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const root = nodes.find((n) => (n.prereq?.length ?? 0) === 0 && (n.unlockAnyOf?.length ?? 0) === 0);
  if (!root) throw new Error(`No root in ${tree.tab}`);

  // Build adjacency strictly from single-parent prereqs (primary tree)
  const children = new Map<string, SkillNodeData[]>();
  for (const n of nodes) {
    for (const p of n.prereq ?? []) {
      const list = children.get(p) ?? [];
      list.push(n);
      children.set(p, list);
    }
  }

  function getSubtree(start: SkillNodeData): SkillNodeData[] {
    const out: SkillNodeData[] = [];
    const stack: SkillNodeData[] = [start];
    const seen = new Set<string>();
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (seen.has(cur.id)) continue;
      seen.add(cur.id);
      out.push(cur);
      for (const ch of children.get(cur.id) ?? []) {
        stack.push(ch);
      }
    }
    return out;
  }

  // Order candidate expansions: outer secret domains first (deepest rings -> leaves), then gastro sub-branches
  const candidates: Array<{ node: SkillNodeData; parent: SkillNodeData; priority: number }> = [];
  for (const n of nodes) {
    if (n.tileKind === 'bridge') continue;
    const prereqs = n.prereq ?? [];
    if (prereqs.length !== 1) continue;
    const parent = byId.get(prereqs[0]);
    if (!parent) continue;

    // Separate different domains (secret islands, industrie, etc.)
    if (parent.domain !== n.domain) {
      candidates.push({
        node: n,
        parent,
        priority: n.domain === 'tiefsee' || n.domain === 'tech' || n.domain === 'medien' ? 10 : 20,
      });
    } else if (parent.id === root.id) {
      // Also separate the primary gastro branches right around the root for airy reading!
      candidates.push({ node: n, parent, priority: 30 });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority || (b.node.ring ?? 0) - (a.node.ring ?? 0));

  const edges = collectEdges(nodes);
  let stretched = 0;

  for (const cand of candidates) {
    const { node, parent } = cand;
    // Skip if already stretched
    if (hexDist(parent.q, parent.r, node.q, node.r) >= 2) continue;

    const dq = node.q - parent.q;
    const dr = node.r - parent.r;
    const primaryDir = unitHexDir(dq, dr);

    // Include any bridge nodes strictly attached inside this subtree's domain that share a parent in the subtree
    const subtree = getSubtree(node);
    const subtreeIds = new Set(subtree.map((s) => s.id));
    for (const n of nodes) {
      if (n.tileKind === 'bridge' && !subtreeIds.has(n.id)) {
        const allParents = [...(n.prereq ?? []), ...(n.unlockAnyOf ?? [])];
        if (allParents.every((pid) => subtreeIds.has(pid))) {
          subtree.push(n);
          subtreeIds.add(n.id);
        }
      }
    }

    // Try shifting subtree outward by +1 step in primaryDir
    const snapshot = subtree.map((s) => ({ s, q: s.q, r: s.r }));
    for (const item of snapshot) {
      item.s.q += primaryDir[0];
      item.s.r += primaryDir[1];
    }

    const maxD = checkMaxEdgeDist(edges);
    const issues = countCrossingsAndOverlaps(nodes, edges);
    if (issues === 0 && maxD <= 2) {
      stretched += 1;
    } else {
      // Revert if it caused any crossing, overlap, or edge > 2
      for (const item of snapshot) {
        item.s.q = item.q;
        item.s.r = item.r;
      }
    }
  }

  // Final pass: also gently expand single-node outer secret domains' children? No, keep islands cohesive!
  // Compute minimum distance between non-connected nodes from different domains
  let clusterDistMin = 99;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (nodes[i].domain === nodes[j].domain) continue;
      const d = hexDist(nodes[i].q, nodes[i].r, nodes[j].q, nodes[j].r);
      if (d < clusterDistMin) clusterDistMin = d;
    }
  }

  return {
    tree: { ...tree, nodes },
    crossings: countCrossingsAndOverlaps(nodes, edges),
    maxDist: checkMaxEdgeDist(edges),
    stretched,
    clusterDistMin,
  };
}

// Execute across all 3 trees
let totalNodes = 0;
let totalCrossings = 0;
const domainCounts = new Map<DomainId, number>();

for (const tab of TABS) {
  const filePath = path.join(DATA_DIR, `${tab}_tree.json`);
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as TreeData;
  const result = airyExpandTree(raw);

  // Verify 0 collisions & 0 crossings before writing
  if (result.crossings !== 0) {
    throw new Error(`[FAIL] ${tab}: ${result.crossings} crossings/overlaps detected!`);
  }
  if (result.maxDist > 2) {
    throw new Error(`[FAIL] ${tab}: max edge dist ${result.maxDist} > 2!`);
  }

  totalNodes += result.tree.nodes.length;
  totalCrossings += result.crossings;
  for (const n of result.tree.nodes) {
    domainCounts.set(n.domain, (domainCounts.get(n.domain) ?? 0) + 1);
  }

  fs.writeFileSync(filePath, `${JSON.stringify(result.tree, null, 2)}\n`, 'utf8');
  console.log(
    `[OK] ${tab}: nodes=${result.tree.nodes.length}, stretchedClusters=${result.stretched}, maxDist=${result.maxDist}, crossings=${result.crossings}`
  );
}

console.log(
  `Done! Total nodes=${totalNodes}, domains=${domainCounts.size}, crossings=${totalCrossings}`
);
