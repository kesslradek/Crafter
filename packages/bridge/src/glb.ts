/**
 * Reading the JSON chunk of a GLB file, with no dependency: a 12-byte header (magic `glTF`,
 * version 2, total length), then chunks of (length, type, data); the first chunk is JSON.
 * Only the fields Crafter relies on are checked; everything else passes through.
 */
import { z } from 'zod';

const magicGltf = 0x46546c67;
const chunkJson = 0x4e4f534a;
const chunkBin = 0x004e4942;

const accessorSchema = z.looseObject({
  count: z.number().int(),
  type: z.string(),
  componentType: z.number().int(),
  min: z.array(z.number()).optional(),
  max: z.array(z.number()).optional(),
});

const gltfSchema = z.looseObject({
  asset: z.looseObject({ version: z.string() }),
  scene: z.number().int().optional(),
  scenes: z.array(z.looseObject({ nodes: z.array(z.number().int()).optional() })).optional(),
  nodes: z
    .array(
      z.looseObject({
        name: z.string().optional(),
        mesh: z.number().int().optional(),
        children: z.array(z.number().int()).optional(),
      }),
    )
    .optional(),
  meshes: z
    .array(
      z.looseObject({
        name: z.string().optional(),
        primitives: z.array(
          z.looseObject({
            attributes: z.record(z.string(), z.number().int()),
            indices: z.number().int().optional(),
          }),
        ),
      }),
    )
    .optional(),
  accessors: z.array(accessorSchema.extend({ bufferView: z.number().int().optional() })).optional(),
  bufferViews: z
    .array(
      z.looseObject({
        buffer: z.number().int(),
        byteOffset: z.number().int().optional(),
        byteLength: z.number().int(),
      }),
    )
    .optional(),
});

export type Gltf = z.infer<typeof gltfSchema>;

export type GlbRead =
  | {
      readonly ok: true;
      readonly gltf: Gltf;
      readonly byteLength: number;
      /** The BIN chunk, or null when the file has none. */
      readonly bin: Uint8Array | null;
    }
  | { readonly ok: false; readonly reason: 'not-glb' | 'invalid-json'; readonly message: string };

/** Parse the header, the JSON chunk and the optional BIN chunk of a GLB file held in memory. */
export function readGlbJson(bytes: Uint8Array): GlbRead {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== magicGltf) {
    return { ok: false, reason: 'not-glb', message: 'The file does not start with the GLB magic.' };
  }
  const version = view.getUint32(4, true);
  const length = view.getUint32(8, true);
  const jsonLength = view.getUint32(12, true);
  if (version !== 2 || length !== bytes.byteLength || view.getUint32(16, true) !== chunkJson) {
    return {
      ok: false,
      reason: 'not-glb',
      message: `GLB header is wrong: version ${version}, length ${length} for ${bytes.byteLength} bytes, or the first chunk is not JSON.`,
    };
  }
  if (20 + jsonLength > bytes.byteLength) {
    return { ok: false, reason: 'not-glb', message: 'The JSON chunk runs past the end of the file.' };
  }
  const text = new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength));
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return { ok: false, reason: 'invalid-json', message: String(error) };
  }
  const parsed = gltfSchema.safeParse(json);
  if (!parsed.success) {
    return { ok: false, reason: 'invalid-json', message: parsed.error.message };
  }
  const binStart = 20 + jsonLength;
  let bin: Uint8Array | null = null;
  if (binStart + 8 <= bytes.byteLength && view.getUint32(binStart + 4, true) === chunkBin) {
    const binLength = view.getUint32(binStart, true);
    bin = bytes.subarray(binStart + 8, binStart + 8 + binLength);
  }
  return { ok: true, gltf: parsed.data, byteLength: length, bin };
}
