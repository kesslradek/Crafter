import { Button } from './Button.tsx';
import { IconSlot } from './Icon.tsx';
import { cx, Text } from './Text.tsx';

export type FileFieldProps = {
  /** Above the box: "FreeCAD model". */
  label: string;
  /** What to choose, under the name: "A FreeCAD file, .FCStd". */
  hint: string;
  /** The button's words: "Choose FreeCAD file…", then "Choose another file…" once one is chosen. */
  buttonLabel: string;
  /** Opens the browser's file chooser; the screen owns the `<input type="file">`. */
  onChoose: () => void;
} & (
  | {
      /** Nothing chosen yet: this sentence instead of a name ("No file chosen"). */
      file?: undefined;
      emptyText: string;
      error?: undefined;
    }
  | {
      /** The chosen file's name and what it is ("386 KB, a FreeCAD file"); never a path. */
      file: { name: string; description: string };
      emptyText?: undefined;
      error?: undefined;
    }
  | {
      /** A refused file: its name, and a sentence that names it and says what to choose instead. */
      file: { name: string; description?: undefined };
      emptyText?: undefined;
      error: string;
    }
);

/** Attaches a file, such as a design's FreeCAD model: the design system's FileField (`cr-file`). */
export function FileField(props: FileFieldProps) {
  return (
    <div className="cr-field" style={{ width: 'auto' }}>
      <span className="cr-field-label">{props.label}</span>
      <div className={cx('cr-file', props.error !== undefined && 'cr-file-invalid')}>
        <IconSlot name="model" size="lg" />
        <div className="cr-file-text">
          {props.file === undefined ? (
            <Text style="body">{props.emptyText}</Text>
          ) : (
            <Text style="code">{props.file.name}</Text>
          )}
          {props.error !== undefined ? (
            <ErrorLine>{props.error}</ErrorLine>
          ) : (
            <Text style="caption" muted>
              {props.file?.description ?? props.hint}
            </Text>
          )}
        </div>
        <Button variant="secondary" label={props.buttonLabel} onClick={props.onChoose} />
      </div>
    </div>
  );
}

/** An error line (`cr-error`): the `warning` icon and a sentence in `danger`, under a field or a group of fields. */
export function ErrorLine({ children }: { children: string }) {
  return (
    <span className="cr-error">
      <IconSlot name="warning" />
      {children}
    </span>
  );
}
