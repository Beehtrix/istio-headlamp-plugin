import { render } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { flatten } from '../components/common/InlineSpec';
import { humanizeKey, SpecTree } from '../components/common/SpecTree';

describe('humanizeKey', () => {
  it('turns Istio schema fields into readable labels', () => {
    expect(humanizeKey('randomSamplingPercentage')).toBe('Random Sampling Percentage');
    expect(humanizeKey('outlierDetection')).toBe('Outlier Detection');
    expect(humanizeKey('host')).toBe('Host');
    expect(humanizeKey('http2MaxRequests')).toBe('Http2 Max Requests');
  });

  // Regression: these keys are data, and rewriting them shows the user a name
  // that does not exist in the cluster.
  it('leaves environment variable names exactly as they are', () => {
    expect(humanizeKey('ISTIO_META_DNS_CAPTURE')).toBe('ISTIO_META_DNS_CAPTURE');
    expect(humanizeKey('GOMAXPROCS')).toBe('GOMAXPROCS');
  });

  it('leaves label and annotation keys alone', () => {
    expect(humanizeKey('app.kubernetes.io/name')).toBe('app.kubernetes.io/name');
    expect(humanizeKey('istio.io/use-waypoint')).toBe('istio.io/use-waypoint');
  });

  it('leaves CEL-style condition keys alone', () => {
    expect(humanizeKey('request.headers[x-admin]')).toBe('request.headers[x-admin]');
    expect(humanizeKey('request.auth.claims[scope]')).toBe('request.auth.claims[scope]');
  });
});

// #100: a header, query parameter or custom tag is named by the user. The keys
// of those maps stay as written, also when the value is an object such as a
// StringMatch, so the name can be read and copied again.
describe('data keys in the spec views', () => {
  const virtualServiceMatch = {
    match: [
      {
        headers: { 'x-user-id': { exact: '42' } },
        queryParams: { 'user-type': { regex: 'admin|owner' } },
        withoutHeaders: { 'x-internal': { present: true } },
      },
    ],
  };

  it('keeps header keys as written in the spec tree', () => {
    const { container } = render(
      createElement(SpecTree, { value: virtualServiceMatch, collapseDepth: 6 })
    );
    expect(container.textContent).toContain('x-user-id');
    expect(container.textContent).toContain('user-type');
    expect(container.textContent).toContain('x-internal');
    expect(container.textContent).not.toContain('X user id');
  });

  it('still tidies schema field names next to a header', () => {
    const { container } = render(
      createElement(SpecTree, {
        value: { headers: { 'x-user-id': { exact: '42' } }, perTryTimeout: '1s' },
        collapseDepth: 6,
      })
    );
    expect(container.textContent?.toLowerCase()).toContain('per try timeout');
  });

  it('keeps header keys as written in the inline view', () => {
    const leaves = flatten(virtualServiceMatch, '', 6);
    const paths = leaves.map(leaf => leaf.path);
    expect(paths).toContain('match[0].headers.x-user-id.exact');
    expect(paths).toContain('match[0].queryparams.user-type.regex');
    expect(paths).not.toContain('match[0].headers.xuserid.exact');
  });

  it('keeps telemetry tag keys as written', () => {
    const leaves = flatten({ customTags: { 'my-tag': { literal: { value: 'dev' } } } }, '', 6);
    expect(leaves.map(leaf => leaf.path)).toContain('customtags.my-tag.literal.value');
  });

  it('keeps the custom tag name but formats schema fields below it in the tree', () => {
    const { container } = render(
      createElement(SpecTree, {
        value: { customTags: { 'my-tag': { environment: { defaultValue: 'dev' } } } },
        collapseDepth: 6,
      })
    );
    expect(container.textContent).toContain('my-tag');
    expect(container.textContent).toContain('Default Value');
    expect(container.textContent).not.toContain('defaultValue');
  });

  it('keeps the custom tag name but formats schema fields below it inline', () => {
    const leaves = flatten(
      { customTags: { 'my-tag': { environment: { defaultValue: 'dev' } } } },
      '',
      6
    );
    const paths = leaves.map(leaf => leaf.path);
    expect(paths).toContain('customtags.my-tag.environment.defaultvalue');
    expect(paths).not.toContain('customtags.my-tag.environment.defaultValue');
  });

  // `set` and `add` belong to a header operation. Outside one they are schema
  // fields, so their keys must be tidied like every other field name.
  it('keeps header operation keys as written below request and response', () => {
    const value = { headers: { request: { set: { 'x-user-id': { exact: '42' } } } } };
    const { container } = render(createElement(SpecTree, { value, collapseDepth: 6 }));
    expect(container.textContent).toContain('x-user-id');
    const paths = flatten(value, '', 6).map(leaf => leaf.path);
    expect(paths).toContain('headers.request.set.x-user-id.exact');
  });

  it('treats set and add as schema fields anywhere else', () => {
    const value = { tls: { set: { mode: 'ISTIO_MUTUAL' } } };
    const { container } = render(createElement(SpecTree, { value, collapseDepth: 6 }));
    expect(container.textContent).toContain('Set');
    expect(container.textContent).toContain('Mode');
    expect(container.textContent).not.toContain('x-user-id');
    const paths = flatten(value, '', 6).map(leaf => leaf.path);
    expect(paths).toContain('tls.set.mode');
  });

  // A cell that shows `customTags` without its field name gets the same rule.
  it('keeps a root data map as written in the inline view', () => {
    const leaves = flatten({ env: { literal: { value: 'dev' } } }, '', 6, true);
    expect(leaves.map(leaf => leaf.path)).toContain('env.literal.value');
  });

  it('keeps the keys of the free-form maps in the inline view', () => {
    const leaves = flatten({ matchLabels: { 'team-id': 'blue' } }, '', 6);
    expect(leaves.map(leaf => leaf.path)).toContain('matchlabels.team-id');
  });

  it('lets the user select a heading that names data', () => {
    const { container } = render(
      createElement(SpecTree, {
        value: { headers: { request: { set: { 'x-user-id': '42' } } } },
        collapseDepth: 6,
      })
    );
    const headings = container.querySelectorAll('[data-selectable="true"]');
    expect(headings.length).toBeGreaterThan(0);
  });
});
