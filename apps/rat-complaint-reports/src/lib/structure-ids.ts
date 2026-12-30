/**
 * The city gives a manhole two numbers. The node ID is digits. The PUC ID (SFPUC's Maximo asset ID) starts with "N-".
 * The database field for the node ID is still named "Structure ID", from before both were recorded.
 */
export const idText = ({ structureId, pucId }: { structureId?: string | null; pucId?: string | null }) =>
  [structureId?.trim() && `Node ID ${structureId.trim()}`, pucId?.trim() && `PUC ID ${pucId.trim()}`].filter(Boolean).join(' · ');

/** True for a PUC ID ("N-11106") sitting where the node ID goes. */
export const looksLikePucId = (nodeId: string | null | undefined) => /^\s*n[-\s]?\d/i.test(nodeId ?? '');

/** A node ID the city could have: digits only. */
export const isNodeId = (value: string | null | undefined) => /^\d{1,10}$/.test(value?.trim() ?? '');
