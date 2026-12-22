export type SandboxAssetKind = 'system' | 'user';

/**
 * 系统内置资产（Native System Assets，assetKind=system）在管理端只读：
 * 与后端沙箱服务一致，展示「系统内置」标识并禁用编辑/删除操作。
 */
export function isSystemAsset(asset: { assetKind?: SandboxAssetKind }): boolean {
  return asset.assetKind === 'system';
}

export function getAssetKindLabel(assetKind?: SandboxAssetKind): '系统内置' | '用户资产' {
  return assetKind === 'system' ? '系统内置' : '用户资产';
}
