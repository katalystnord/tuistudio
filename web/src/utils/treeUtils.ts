// Utilities for working with component trees

import type { ComponentNode } from '../types';

/**
 * Find a component node by ID in a tree
 */
export function findNodeById(root: ComponentNode | null, id: string): ComponentNode | null {
  if (!root) return null;
  if (root.id === id) return root;

  for (const child of root.children) {
    const found = findNodeById(child, id);
    if (found) return found;
  }

  return null;
}

/**
 * Find the parent of a node
 */
export function findParentNode(root: ComponentNode | null, targetId: string): ComponentNode | null {
  if (!root) return null;

  for (const child of root.children) {
    if (child.id === targetId) return root;
    const found = findParentNode(child, targetId);
    if (found) return found;
  }

  return null;
}

/**
 * Clone a component node deeply
 */
export function cloneNode(node: ComponentNode): ComponentNode {
  return {
    ...node,
    props: { ...node.props },
    layout: { ...node.layout },
    style: { ...node.style },
    events: { ...node.events },
    children: node.children.map(cloneNode),
  };
}

/**
 * Flatten a tree into a Map for quick lookup
 */
export function flattenTree(root: ComponentNode | null): Map<string, ComponentNode> {
  const map = new Map<string, ComponentNode>();

  function traverse(node: ComponentNode) {
    map.set(node.id, node);
    node.children.forEach(traverse);
  }

  if (root) {
    traverse(root);
  }

  return map;
}
