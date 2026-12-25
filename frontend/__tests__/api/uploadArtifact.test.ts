/**
 * Uploading an artifact: what is sent, how far it has got, and what comes of each answer.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, setSignedOutHandler, uploadArtifact } from '../../src/api/client';

/** The request under way, answered by the test. */
class FakeRequest {
  static last: FakeRequest;
  upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  status = 0;
  response: unknown = null;
  open = vi.fn();
  setRequestHeader = vi.fn();
  send = vi.fn();
  constructor() { FakeRequest.last = this; }
  answer(status: number, response: unknown) { Object.assign(this, { status, response }); this.onload!(); }
}

const file = new File(['x'], 'mi vídeo.mp4');

beforeEach(() => { vi.stubGlobal('XMLHttpRequest', FakeRequest); });
afterEach(() => { vi.unstubAllGlobals(); setSignedOutHandler(() => {}); });

describe('uploadArtifact', () => {
  it('sends the file as it is, tells how much has gone up and gives the answer', async () => {
    const seen: number[] = [];
    const sent = uploadArtifact('web', file, { taskId: 't1', as: 'result' }, (percent) => seen.push(percent));
    const { last } = FakeRequest;
    expect(last.open).toHaveBeenCalledWith('POST', '/api/v1/spaces/web/artifacts?name=mi+v%C3%ADdeo.mp4&taskId=t1&as=result');
    expect(last.send).toHaveBeenCalledWith(file);
    last.upload.onprogress!({ lengthComputable: false, loaded: 0, total: 0 });   // an empty file
    last.upload.onprogress!({ lengthComputable: true, loaded: 1, total: 3 });
    last.upload.onprogress!({ lengthComputable: true, loaded: 3, total: 3 });
    last.answer(201, { created: true });
    await expect(sent).resolves.toEqual({ created: true });
    expect(seen).toEqual([33, 100]);
  });

  it('gives the reason of a refusal, and says when nobody is signed in any more', async () => {
    const signedOut = vi.fn();
    setSignedOutHandler(signedOut);
    const refused = uploadArtifact('web', file);
    FakeRequest.last.answer(415, { error: { code: 'UNSUPPORTED_TYPE', message: 'It is not a video.' } });
    await expect(refused).rejects.toEqual(new ApiError('It is not a video.', 415, 'UNSUPPORTED_TYPE'));
    const expired = uploadArtifact('web', file);
    FakeRequest.last.answer(401, { error: { code: 'UNAUTHENTICATED', message: 'Sign in.' } });
    await expect(expired).rejects.toThrow('Sign in.');
    expect(signedOut).toHaveBeenCalledOnce();
    const odd = uploadArtifact('web', file);
    FakeRequest.last.answer(502, null);   // a proxy, with a page of its own
    await expect(odd).rejects.toThrow('HTTP 502');
  });

  it('says that one cut off did not finish', async () => {
    const cut = uploadArtifact('web', file);
    FakeRequest.last.onerror!();
    await expect(cut).rejects.toThrow('mi vídeo.mp4 did not finish uploading');
  });
});
