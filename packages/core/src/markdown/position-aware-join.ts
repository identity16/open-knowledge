import type { Join } from 'mdast-util-to-markdown';
import type { Position } from 'unist';
import { isBlankLineParagraph } from './zero-emission-blocks.ts';

type MaybePositioned = { position?: Position };
type MaybeTyped = {
  type?: string;
  data?: { sourceContiguousNext?: boolean };
};
type FlowNode = Parameters<Join>[0];

function isContiguousHeadingWithParagraph(left: FlowNode, right: FlowNode): boolean {
  const lt = left as MaybeTyped;
  const rt = right as MaybeTyped;
  return lt.type === 'heading' && lt.data?.sourceContiguousNext === true && rt.type === 'paragraph';
}

function opensWithEmptyItem(node: FlowNode): boolean {
  if (node.type !== 'list') return false;
  const first = node.children[0];
  if (!first) return false;
  const [lead, ...rest] = first.children;
  return rest.length === 0 && (lead === undefined || isBlankLineParagraph(lead));
}

function isParagraphBeforeEmptyItemList(left: FlowNode, right: FlowNode): boolean {
  return left.type === 'paragraph' && !isBlankLineParagraph(left) && opensWithEmptyItem(right);
}

export const positionAwareBlankLineJoin: Join = (left, right) => {
  if (isBlankLineParagraph(left)) return 0;
  if (isParagraphBeforeEmptyItemList(left, right)) return 1;
  if (isContiguousHeadingWithParagraph(left, right)) return 0;
  const lp = (left as MaybePositioned).position;
  const rp = (right as MaybePositioned).position;
  if (!lp || !rp) return undefined;
  const gap = rp.start.line - lp.end.line - 1;
  return gap >= 1 ? gap : undefined;
};
