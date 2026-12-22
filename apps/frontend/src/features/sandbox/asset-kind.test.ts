import { describe, expect, it } from 'vitest';
import { getAssetKindLabel, isSystemAsset } from './asset-kind';

describe('sandbox asset kind boundary', () => {
  it('treats only assetKind=system as read-only system asset', () => {
    expect(isSystemAsset({ assetKind: 'system' })).toBe(true);
    expect(isSystemAsset({ assetKind: 'user' })).toBe(false);
    expect(isSystemAsset({})).toBe(false);
  });

  it('maps asset kind labels', () => {
    expect(getAssetKindLabel('system')).toBe('系统内置');
    expect(getAssetKindLabel('user')).toBe('用户资产');
    expect(getAssetKindLabel(undefined)).toBe('用户资产');
  });
});
