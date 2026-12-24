// "Design details" (D21, FR-02): the intended use, the room conditions and the target moisture
// content, edited together by `updateDesignDetails`. Takes data and callbacks; fetches nothing.
import { DimensionField, Dialog, ErrorLine, PropertyList, TextField } from '@crafter/ui';
import { useState } from 'react';

export interface DesignDetailsValues {
  readonly intendedUse: string | null;
  readonly roomConditions: string | null;
  readonly targetMoistureContentPct: number | null;
}

export interface DesignDetailsDialogProps {
  readonly code: string;
  readonly values: DesignDetailsValues;
  /** The model file to open in FreeCAD, relative to the library; null without a model. */
  readonly modelPath: string | null;
  readonly folderPath: string;
  readonly saving: boolean;
  /** The server's refusal, naming what is wrong. */
  readonly error: string | null;
  readonly onSave: (values: DesignDetailsValues) => void;
  readonly onClose: () => void;
}

const parsePercent = (text: string): number | null | 'invalid' => {
  const trimmed = text.trim().replace(',', '.');
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : 'invalid';
};

export function DesignDetailsDialog({
  code,
  values,
  modelPath,
  folderPath,
  saving,
  error,
  onSave,
  onClose,
}: DesignDetailsDialogProps) {
  const [intendedUse, setIntendedUse] = useState(values.intendedUse ?? '');
  const [roomConditions, setRoomConditions] = useState(values.roomConditions ?? '');
  const [moisture, setMoisture] = useState(
    values.targetMoistureContentPct === null ? '' : String(values.targetMoistureContentPct),
  );
  const parsed = parsePercent(moisture);
  const moistureError =
    parsed === 'invalid'
      ? `${moisture} is not a number. Type the target moisture content in per cent, such as 9.`
      : undefined;

  return (
    <Dialog
      id="design-details"
      title={`Details of ${code}`}
      cancel={{ label: 'Cancel' }}
      confirm={{
        variant: 'primary',
        label: saving ? 'Saving…' : 'Save details',
        disabled: saving || parsed === 'invalid',
        onClick: () => {
          if (parsed === 'invalid') return;
          onSave({
            intendedUse: intendedUse.trim() === '' ? null : intendedUse,
            roomConditions: roomConditions.trim() === '' ? null : roomConditions,
            targetMoistureContentPct: parsed,
          });
        },
      }}
      closeLabel="Close without saving"
      onClose={onClose}
      details={
        <>
          <TextField
            label="Intended use"
            value={intendedUse}
            onChange={setIntendedUse}
            width="auto"
            help="Where and how the fitting will be used."
          />
          <TextField
            label="Room conditions"
            value={roomConditions}
            onChange={setRoomConditions}
            width="auto"
            help="Heating, humidity, sunlight: what the wood will live in."
          />
          {moistureError === undefined ? (
            <DimensionField
              label="Target moisture content"
              unit="%"
              value={moisture}
              onChange={setMoisture}
              help="Between 3 and 30. Printed on the cut list; until it is set, the list says Not set."
            />
          ) : (
            <DimensionField
              label="Target moisture content"
              unit="%"
              value={moisture}
              onChange={setMoisture}
              error={moistureError}
            />
          )}
          {error === null ? null : <ErrorLine>{error}</ErrorLine>}
          <PropertyList
            items={[
              { term: 'Folder in the library', kind: 'code', value: folderPath },
              modelPath === null
                ? { term: 'Model file', kind: 'missing', value: 'None attached' }
                : { term: 'Model file, the one to edit in FreeCAD', kind: 'code', value: modelPath },
            ]}
          />
        </>
      }
    >
      These describe where the fitting will live. They are kept by Crafter; the model file is not touched.
    </Dialog>
  );
}
