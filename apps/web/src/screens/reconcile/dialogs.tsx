// The dialogs of the reconcile screen. Every command that writes the model file asks first, with
// what Crafter will write, how it writes safely, and what is and is not known about a file that
// is open in FreeCAD (docs/spikes/S6-stamp-while-open.md: inferred, not yet observed).
import type { MissingPart, UnlinkedSolidFinding } from '@crafter/schema/api';
import {
  Cell,
  CellStack,
  Dialog,
  LayerLabel,
  Notice,
  Radio,
  Table,
  TableHead,
  TableRow,
  TableWrap,
  Text,
} from '@crafter/ui';
import { useState } from 'react';
import { layerOf } from '../../app/labels.ts';
import { count, formatCodes, formatTime } from '../../app/format.ts';
import { formatFinishedSize } from './format.ts';

const fileName = 'model.FCStd';

/** How Crafter writes the model (guidelines 7.3), and the open-file risk as far as it is known (S6). */
export function HowCrafterWrites({ importedAt }: { importedAt: string | null }) {
  const read =
    importedAt === null ? 'the file Crafter last read' : `the file read at ${formatTime(importedAt)}`;
  return (
    <>
      <div className="rc-stack-tight">
        <Text style="overline" muted as="h4">
          How Crafter writes
        </Text>
        <ol className="rc-steps cr-t-body">
          <li>
            Checks that {fileName} is still {read}. If it was saved in FreeCAD since, nothing is written:
            import again first.
          </li>
          <li>
            Writes to a copy, checks that no shape changed and that every part is one valid solid, then puts
            the copy in place. The current file is kept in model/backup/, with the four before it.
          </li>
          <li>Imports the model again.</li>
        </ol>
        <Text style="caption" muted as="p">
          The file&apos;s colours, view and thumbnail are copied over unchanged. Whether FreeCAD shows them as
          before has not been checked in FreeCAD yet.
        </Text>
      </div>
      <Notice tone="raised" title={`Close ${fileName} in FreeCAD first`}>
        Crafter cannot tell whether the file is open in FreeCAD. If it is, FreeCAD keeps the file as it was
        before this write, and saving there afterwards would most likely put that copy back over the new IDs.
        What FreeCAD does when the file under it changes has not been checked yet. Close the file in FreeCAD
        now, and open it again when Crafter has finished.
      </Notice>
    </>
  );
}

type WriteDialogFrame = {
  readonly importedAt: string | null;
  readonly busy: boolean;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
};

/** Confirming unlinked solids (design E): what each object gets, then how Crafter writes. */
export function ConfirmSolidsDialog({
  rows,
  importedAt,
  busy,
  onConfirm,
  onClose,
}: WriteDialogFrame & {
  rows: readonly { solid: UnlinkedSolidFinding; code: string; layerCode: string }[];
}) {
  const codes = rows.map((row) => row.code);
  const ids = count(rows.length, 'ID');
  return (
    <Dialog
      id="rc-confirm"
      title={`Write ${ids} into the model file`}
      cancel={{ label: 'Cancel' }}
      confirm={{ variant: 'primary', label: busy ? 'Writing…' : `Write ${ids}`, onClick: onConfirm }}
      closeLabel="Close without writing"
      onClose={onClose}
      details={
        <>
          <TableWrap>
            <Table compact>
              <TableHead>
                <TableRow>
                  <Cell header="col" widthPercent={40}>
                    Object
                  </Cell>
                  <Cell header="col" widthPercent={36}>
                    Layer, in the plan
                  </Cell>
                  <Cell header="col" widthPercent={24}>
                    Gets
                  </Cell>
                </TableRow>
              </TableHead>
              <tbody>
                {rows.map(({ solid, code, layerCode }) => {
                  const layer = layerOf(layerCode);
                  return (
                    <TableRow key={solid.objectName}>
                      <Cell header="row">
                        <CellStack>
                          <Text style="code">{solid.objectName}</Text>
                          <Text style="body">{solid.label}</Text>
                        </CellStack>
                      </Cell>
                      <Cell>
                        {layer === undefined ? (
                          layerCode
                        ) : (
                          <LayerLabel layer={layer.layer} name={layer.name} />
                        )}
                      </Cell>
                      <Cell kind="code">{code}</Cell>
                    </TableRow>
                  );
                })}
              </tbody>
            </Table>
          </TableWrap>
          <Text style="caption" muted as="p">
            {formatCodes(codes)} {codes.length === 1 ? 'is the next free code' : 'are the next free codes'},
            in the order of the list. A code is never given out twice, even after its part is deleted. The
            layer is kept in the plan only, not in the file.
          </Text>
          <HowCrafterWrites importedAt={importedAt} />
        </>
      }
    >
      Crafter will change <Text style="code">{fileName}</Text>: it adds a CrafterId property to{' '}
      {rows.length === 1 ? 'the object' : `the ${rows.length} objects`} below and saves the file. No shape,
      name, label or parameter changes.
    </Dialog>
  );
}

/** Reassigning a missing part (design F): any unlinked solid may take it; a suggestion is only a suggestion (D9). */
export function ReassignDialog({
  part,
  solids,
  importedAt,
  busy,
  onConfirm,
  onClose,
}: Omit<WriteDialogFrame, 'onConfirm'> & {
  part: MissingPart;
  solids: readonly UnlinkedSolidFinding[];
  onConfirm: (objectName: string) => void;
}) {
  const suggested = solids.find((solid) => part.suggestedSolids.includes(solid.objectName));
  const [chosen, setChosen] = useState<string | null>(suggested?.objectName ?? solids[0]?.objectName ?? null);
  const name = part.lastLabel ?? part.lastObjectName;
  const title = `Reassign ${part.code}${name === null ? '' : `, ${name}`}`;
  return (
    <Dialog
      id="rc-reassign"
      title={title}
      cancel={{ label: 'Cancel' }}
      confirm={{
        variant: 'primary',
        label: busy ? 'Writing…' : `Reassign and write ${part.code}`,
        onClick: () => {
          if (chosen !== null) onConfirm(chosen);
        },
      }}
      closeLabel="Close without reassigning"
      onClose={onClose}
      details={
        <>
          <fieldset className="rc-fieldset">
            <legend className="cr-t-label">Solid that takes {part.code}</legend>
            <TableWrap>
              <Table compact>
                <TableHead>
                  <TableRow>
                    <Cell header="col" widthPercent={9}>
                      <span className="cr-sr-only">Choose</span>
                    </Cell>
                    <Cell header="col" widthPercent={33}>
                      Object
                    </Cell>
                    <Cell header="col" widthPercent={28}>
                      Finished size
                    </Cell>
                    <Cell header="col" widthPercent={30}>
                      Against {part.code} when last seen
                    </Cell>
                  </TableRow>
                </TableHead>
                <tbody>
                  {solids.map((solid) => (
                    <TableRow
                      key={solid.objectName}
                      {...(chosen === solid.objectName ? { state: 'selected' } : {})}
                    >
                      <Cell>
                        <Radio
                          label={`${solid.objectName} takes ${part.code}`}
                          labelHidden
                          name="rc-reassign-target"
                          checked={chosen === solid.objectName}
                          onSelect={() => {
                            setChosen(solid.objectName);
                          }}
                        />
                      </Cell>
                      <Cell header="row">
                        <CellStack>
                          <Text style="code">{solid.objectName}</Text>
                          <Text style="body">{solid.label}</Text>
                        </CellStack>
                      </Cell>
                      <Cell kind="dimension">{formatFinishedSize(solid.finishedSize)}</Cell>
                      <Cell>
                        {part.suggestedSolids.includes(solid.objectName)
                          ? 'Same shape. Only a suggestion: a mirror image matches too.'
                          : 'Different shape'}
                      </Cell>
                    </TableRow>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          </fieldset>
          <Text style="body" as="p">
            After this, {part.code} takes the shape and place of the solid you choose. If they differ from
            what {part.code} had, it shows as geometry changed at the next import.
          </Text>
          <HowCrafterWrites importedAt={importedAt} />
        </>
      }
    >
      Choose the solid that takes over {part.code}. The record keeps its code and everything in it, and
      Crafter writes {part.code} into that object in <Text style="code">{fileName}</Text>.
    </Dialog>
  );
}

/** Keeping a duplicated ID on one object (design C): the others lose it (D7). */
export function ResolveDialog({
  crafterId,
  keep,
  others,
  importedAt,
  busy,
  onConfirm,
  onClose,
}: WriteDialogFrame & { crafterId: string; keep: string; others: readonly string[] }) {
  return (
    <Dialog
      id="rc-resolve"
      title={`Keep ${crafterId} on ${keep}`}
      cancel={{ label: 'Cancel' }}
      confirm={{
        variant: 'primary',
        label: busy ? 'Writing…' : `Keep ${crafterId} on ${keep}`,
        onClick: onConfirm,
      }}
      closeLabel="Close without writing"
      onClose={onClose}
      details={<HowCrafterWrites importedAt={importedAt} />}
    >
      Crafter will change <Text style="code">{fileName}</Text>: it removes the CrafterId property from{' '}
      {others.join(', ')} and saves the file. {keep} keeps {crafterId}. No shape, name, label or parameter
      changes. At the next import {others.length === 1 ? 'that object is' : 'those objects are'} listed as{' '}
      {others.length === 1 ? 'a solid' : 'solids'} with no ID: add {others.length === 1 ? 'it' : 'them'} as
      new parts, or leave {others.length === 1 ? 'it' : 'them'}.
    </Dialog>
  );
}

/** Deleting the record of a missing part: a deletion, so the danger button, naming what goes. */
export function DeleteDialog({
  part,
  busy,
  onConfirm,
  onClose,
}: {
  part: MissingPart;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const name = part.lastLabel ?? part.lastObjectName;
  return (
    <Dialog
      id="rc-delete"
      title={`Delete the record of ${part.code}${name === null ? '' : `, ${name}`}?`}
      cancel={{ label: 'Cancel' }}
      confirm={{
        variant: 'danger',
        icon: 'delete',
        label: busy ? 'Deleting…' : `Delete ${part.code}`,
        onClick: onConfirm,
      }}
      closeLabel="Close without deleting"
      onClose={onClose}
    >
      This deletes {part.code} and its record (kind, material, grain, rough size and length) from the draft
      revision. If it leads a group of identical parts, the next member by code takes over the group and the
      record. The code {part.code} is never given out again. The model file is not touched.
    </Dialog>
  );
}
