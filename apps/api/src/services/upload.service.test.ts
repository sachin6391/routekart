import { createHash } from 'node:crypto';
import {
  createProofUploadSignature,
  isOwnProofPhoto,
  proofFolder,
  signParams,
} from './upload.service';

const BIZ = '64b7f0c2a1b2c3d4e5f60718';
const base = 'https://res.cloudinary.com/routekart-test/image/upload';

describe('signParams', () => {
  it('matches Cloudinary’s documented example', () => {
    // From Cloudinary's "Generating authentication signatures" docs.
    expect(
      signParams(
        {
          eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
          public_id: 'sample_image',
          timestamp: 1315060510,
        },
        'abcd',
      ),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });

  it('sorts params and appends the secret', () => {
    const expected = createHash('sha1').update('a=1&b=2secret').digest('hex');
    expect(signParams({ b: 2, a: 1 }, 'secret')).toBe(expected);
  });
});

describe('createProofUploadSignature', () => {
  it('signs folder and timestamp for this business, without the secret', () => {
    const sig = createProofUploadSignature(BIZ, 1_700_000_000_000);
    expect(sig).toEqual({
      uploadUrl: 'https://api.cloudinary.com/v1_1/routekart-test/image/upload',
      apiKey: '123456789012345',
      timestamp: 1_700_000_000,
      folder: proofFolder(BIZ),
      signature: signParams(
        { folder: proofFolder(BIZ), timestamp: 1_700_000_000 },
        'test-cloudinary-secret',
      ),
    });
    expect(JSON.stringify(sig)).not.toContain('test-cloudinary-secret');
  });
});

describe('isOwnProofPhoto', () => {
  it('accepts our cloud and folder', () => {
    expect(isOwnProofPhoto(`${base}/v1712345678/routekart/${BIZ}/proofs/abc_123.jpg`, BIZ)).toBe(
      true,
    );
    expect(isOwnProofPhoto(`${base}/routekart/${BIZ}/proofs/abc.png`, BIZ)).toBe(true);
  });

  it('rejects other domains, clouds, folders and businesses', () => {
    for (const url of [
      `https://evil.example.com/image/upload/v1/routekart/${BIZ}/proofs/a.jpg`,
      `https://res.cloudinary.com/someone-else/image/upload/v1/routekart/${BIZ}/proofs/a.jpg`,
      `${base}/v1/routekart/${BIZ}/other/a.jpg`,
      `${base}/v1/routekart/64b7f0c2a1b2c3d4e5f60719/proofs/a.jpg`,
      `http://res.cloudinary.com/routekart-test/image/upload/v1/routekart/${BIZ}/proofs/a.jpg`,
      `${base}/v1/routekart/${BIZ}/proofs/a.jpg?x=1`,
      `${base}/v1/routekart/${BIZ}/proofs/../x/a.jpg`,
    ]) {
      expect(isOwnProofPhoto(url, BIZ)).toBe(false);
    }
  });
});
