// The stop (design C, guidelines 7.4, D7): one ID on two or more objects. The owner says which
// object keeps it, one code at a time, and nothing else is shown as reconciled until all are settled.
import type { DuplicateId } from '@crafter/schema/api';
import {
  Button,
  Cell,
  Notice,
  Radio,
  Section,
  SectionHead,
  Table,
  TableHead,
  TableRow,
  TableWrap,
  Text,
} from '@crafter/ui';
import { useState } from 'react';
import { formatList } from '../../app/format.ts';

const fileName = 'model.FCStd';

export function StoppedView({
  duplicates,
  onKeep,
}: {
  duplicates: readonly DuplicateId[];
  /** Opens the write dialog for keeping `crafterId` on `objectName`. */
  onKeep: (crafterId: string, objectName: string, others: readonly string[]) => void;
}) {
  const [first, ...rest] = duplicates;
  const [keep, setKeep] = useState<{ crafterId: string; objectName: string } | null>(null);
  if (first === undefined) return null;
  const chosen = keep !== null && keep.crafterId === first.crafterId ? keep.objectName : null;
  const others = first.objectNames.filter((name) => name !== chosen);
  const ids = duplicates.map((d) => d.crafterId);
  return (
    <>
      <Notice
        tone="danger"
        badge="Import stopped"
        title={
          duplicates.length === 1
            ? `${first.crafterId} is on ${first.objectNames.length} objects in the model`
            : `${formatList(ids)} are each on more than one object in the model`
        }
      >
        A copy made in FreeCAD carries the same CrafterId as the original. Until each ID is on one object,
        Crafter compares nothing from this import: the plan still holds what the import before found.
      </Notice>

      <Section>
        <SectionHead title={`Which object keeps ${first.crafterId}?`} />
        <fieldset className="rc-fieldset">
          <legend className="cr-sr-only">Object that keeps {first.crafterId}</legend>
          <TableWrap>
            <Table>
              <TableHead>
                <TableRow>
                  <Cell header="col" widthPercent={8}>
                    <span className="cr-sr-only">Keeps the ID</span>
                  </Cell>
                  <Cell header="col" widthPercent={92}>
                    Object carrying {first.crafterId}
                  </Cell>
                </TableRow>
              </TableHead>
              <tbody>
                {first.objectNames.map((name) => (
                  <TableRow key={name} {...(chosen === name ? { state: 'selected' } : {})}>
                    <Cell>
                      <Radio
                        label={`${name} keeps ${first.crafterId}`}
                        labelHidden
                        name={`rc-keep-${first.crafterId}`}
                        checked={chosen === name}
                        onSelect={() => {
                          setKeep({ crafterId: first.crafterId, objectName: name });
                        }}
                      />
                    </Cell>
                    <Cell header="row">
                      <Text style="code">{name}</Text>
                    </Cell>
                  </TableRow>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </fieldset>
        <div className="rc-stack rc-measure">
          <Text style="body" as="p">
            {chosen === null ? (
              <>
                Choose the object that is the part. Crafter then removes CrafterId from every other one and
                saves {fileName}.
              </>
            ) : (
              <>
                Crafter then removes CrafterId from <Text style="code">{formatList(others)}</Text> and saves{' '}
                {fileName}. At the next import {others.length === 1 ? 'it is' : 'they are'} listed as{' '}
                {others.length === 1 ? 'a solid' : 'solids'} with no ID: add{' '}
                {others.length === 1 ? 'it' : 'them'} as new parts, or leave{' '}
                {others.length === 1 ? 'it' : 'them'}.
              </>
            )}
          </Text>
        </div>
        <div className="rc-actions">
          <Button
            variant="primary"
            label={chosen === null ? `Keep ${first.crafterId} on…` : `Keep ${first.crafterId} on ${chosen}…`}
            disabled={chosen === null}
            onClick={() => {
              if (chosen !== null) onKeep(first.crafterId, chosen, others);
            }}
          />
          <Text style="body" muted>
            Or fix it in FreeCAD: delete the copy or its CrafterId property, save, and import again.
          </Text>
        </div>
      </Section>

      {rest.length === 0 ? null : (
        <Notice tone="quiet" title={`Then ${formatList(rest.map((d) => d.crafterId))}`}>
          One code at a time. After {first.crafterId}, the same question for{' '}
          {rest.map((d) => `${d.crafterId} (on ${formatList(d.objectNames)})`).join('; ')}.
        </Notice>
      )}
      <Notice tone="quiet" title="The rest of this import is held">
        The other parts were read from the file. They are compared with the plan once every ID is on one
        object.
      </Notice>
    </>
  );
}
