// New design (artboard B): `createDesign`, then `attachModel` with the chosen `.FCStd` as an
// upload, then `importModel` (roadmap V1.1, V1.2). Each step that fails says so where the owner
// lands, with what to do next; a design that was created is never left unannounced.
import { designCodePattern } from '@crafter/schema/closed-sets';
import { Button, FileField, Notice, Shell, Text, TextField } from '@crafter/ui';
import { useRef, useState, type SyntheticEvent } from 'react';
import { useAttachModel, useCreateDesign, useImportModel } from '../../api/designs.ts';
import { navigate } from '../../app/navigation.ts';
import { importFailureWording } from '../../app/import-failure.ts';
import { designPath, designsPath } from '../../pages.ts';
import { modelFilePath } from '../../app/format.ts';

type Phase = 'idle' | 'creating' | 'attaching' | 'importing';

const phaseLabel = (phase: Phase): string => {
  switch (phase) {
    case 'idle':
      return 'Create design';
    case 'creating':
      return 'Creating…';
    case 'attaching':
      return 'Copying the model…';
    case 'importing':
      return 'Importing…';
  }
};

const sizeOf = (bytes: number): string =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function NewDesignPage() {
  const create = useCreateDesign();
  const attach = useAttachModel();
  const importer = useImportModel();
  const fileInput = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [intendedUse, setIntendedUse] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [codeError, setCodeError] = useState<string | undefined>(undefined);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    const trimmedCode = code.trim();
    const codeWrong = designCodePattern.test(trimmedCode)
      ? undefined
      : trimmedCode === ''
        ? 'Type a code, such as HX-001.'
        : `${trimmedCode} is not a design code. Write two to four capital letters, a hyphen and three digits, such as HX-001.`;
    const nameWrong = name.trim() === '' ? 'Type the design’s name.' : undefined;
    setCodeError(codeWrong);
    setNameError(nameWrong);
    setFailure(null);
    if (codeWrong !== undefined || nameWrong !== undefined) return;

    setPhase('creating');
    const created = await create.mutateAsync({ code: trimmedCode, name: name.trim(), intendedUse });
    if (!created.ok) {
      setPhase('idle');
      if (created.failure.reason === 'design-code-taken') {
        setCodeError(`${trimmedCode} is already the code of another design. Choose another code.`);
      } else {
        setFailure(created.failure.message);
      }
      return;
    }
    const designCode = created.value.design.code;
    const modelPath = modelFilePath(created.value.design.folderPath);
    if (file === null) {
      navigate(designPath(designCode), {
        tone: 'good',
        title: `${designCode} created`,
        message:
          'It has its first draft revision, R01, and its folder in the library. Attach its FreeCAD model below.',
      });
      return;
    }
    setPhase('attaching');
    const attached = await attach.mutateAsync({ designCode, file });
    if (!attached.ok) {
      navigate(designPath(designCode), {
        tone: 'danger',
        badge: 'Not attached',
        title: `${designCode} was created without its model`,
        message: `${file.name} was not attached: ${attached.failure.message} Attach a FreeCAD file below.`,
      });
      return;
    }
    setPhase('importing');
    const imported = await importer.mutateAsync({ designCode });
    if (!imported.ok) {
      // The one wording of an import failure, as the shell and the reconcile screen say it.
      const notice = importFailureWording(designCode, imported.failure);
      navigate(designPath(designCode), {
        tone: 'danger',
        badge: notice.badge ?? 'Import failed',
        title: notice.title,
        message: `${designCode} was created and ${file.name} copied into the library as ${modelPath}. ${notice.body}`,
      });
      return;
    }
    navigate(designPath(designCode), {
      tone: 'good',
      title: `${designCode} created and its model imported`,
      message: `${file.name} was copied into the library as ${modelPath}. From now on, open and edit that copy in FreeCAD; the file you chose is not read again.`,
    });
  };

  const busy = phase !== 'idle';
  return (
    <>
      <Shell
        appBar={{
          homeHref: designsPath,
          crumbs: [{ label: 'Designs', href: designsPath }],
          current: 'New design',
        }}
      />
      <main className="app-page app-page-form">
        <div className="cr-val">
          <Text style="title" as="h1">
            New design
          </Text>
          <Text style="body" muted as="p">
            Crafter makes the design, its first draft revision R01 and its folder in the library.
          </Text>
        </div>
        <form
          className="app-fields"
          aria-label="New design"
          noValidate
          onSubmit={(event) => {
            void submit(event);
          }}
        >
          <div className="app-field-row">
            {codeError === undefined ? (
              <TextField label="Code" value={code} onChange={setCode} help="As HX-001" disabled={busy} />
            ) : (
              <TextField label="Code" value={code} onChange={setCode} error={codeError} disabled={busy} />
            )}
            {nameError === undefined ? (
              <TextField
                label="Name"
                value={name}
                onChange={setName}
                width="auto"
                help="Shown on every sheet."
                disabled={busy}
              />
            ) : (
              <TextField
                label="Name"
                value={name}
                onChange={setName}
                width="auto"
                error={nameError}
                disabled={busy}
              />
            )}
          </div>
          <Text style="caption" muted as="p">
            The code is two to four capital letters, a hyphen and three digits, 001 to 999. It is permanent:
            it names the design&apos;s folder and is printed on every sheet.
          </Text>
          <TextField
            label="Intended use (optional)"
            value={intendedUse}
            onChange={setIntendedUse}
            width="auto"
            help="Where and how the fitting will be used."
            disabled={busy}
          />
          <input
            ref={fileInput}
            className="cr-sr-only"
            type="file"
            accept=".FCStd,.fcstd"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              setFile(event.currentTarget.files?.[0] ?? null);
            }}
          />
          {file === null ? (
            <FileField
              label="FreeCAD model (optional, can be attached later)"
              hint="A FreeCAD file, .FCStd"
              buttonLabel="Choose FreeCAD file…"
              emptyText="No file chosen"
              onChoose={() => fileInput.current?.click()}
            />
          ) : (
            <FileField
              label="FreeCAD model (optional, can be attached later)"
              hint="A FreeCAD file, .FCStd"
              buttonLabel="Choose another file…"
              file={{ name: file.name, description: sizeOf(file.size) }}
              onChoose={() => fileInput.current?.click()}
            />
          )}
          <Notice tone="raised" icon="model" title="Crafter keeps its own copy of the file">
            {`When you create the design, ${file === null ? 'the file you attach' : file.name} is copied into the design's folder in the library, as model/model.FCStd. From then on, open and edit that copy in FreeCAD. The file you chose is never read again: changes you save to it do not reach Crafter.`}
          </Notice>
          {failure === null ? null : (
            <Notice tone="danger" badge="Not created" title="The design was not created">
              {failure}
            </Notice>
          )}
          <div className="app-form-foot">
            <Button variant="primary" type="submit" label={phaseLabel(phase)} disabled={busy} />
            <Button
              variant="quiet"
              label="Cancel"
              disabled={busy}
              onClick={() => {
                navigate(designsPath);
              }}
            />
          </div>
        </form>
      </main>
    </>
  );
}
