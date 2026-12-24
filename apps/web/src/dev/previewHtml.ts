// Each ported component's preview.html from the design-system snapshot, bundled at build time.
// Keyed by the component's folder name, as `@crafter/ui/previews` names them.

import badge from '@crafter/ui/design-system/components/Badge/preview.html?raw';
import button from '@crafter/ui/design-system/components/Button/preview.html?raw';
import checkbox from '@crafter/ui/design-system/components/Checkbox/preview.html?raw';
import dialog from '@crafter/ui/design-system/components/Dialog/preview.html?raw';
import draftMark from '@crafter/ui/design-system/components/DraftMark/preview.html?raw';
import emptyState from '@crafter/ui/design-system/components/EmptyState/preview.html?raw';
import fileField from '@crafter/ui/design-system/components/FileField/preview.html?raw';
import grainMark from '@crafter/ui/design-system/components/GrainMark/preview.html?raw';
import iconButton from '@crafter/ui/design-system/components/IconButton/preview.html?raw';
import labels from '@crafter/ui/design-system/components/Labels/preview.html?raw';
import legend from '@crafter/ui/design-system/components/Legend/preview.html?raw';
import link from '@crafter/ui/design-system/components/Link/preview.html?raw';
import materialPicker from '@crafter/ui/design-system/components/MaterialPicker/preview.html?raw';
import missingValue from '@crafter/ui/design-system/components/MissingValue/preview.html?raw';
import notice from '@crafter/ui/design-system/components/Notice/preview.html?raw';
import panel from '@crafter/ui/design-system/components/Panel/preview.html?raw';
import paperTable from '@crafter/ui/design-system/components/PaperTable/preview.html?raw';
import partPreview from '@crafter/ui/design-system/components/PartPreview/preview.html?raw';
import propertyList from '@crafter/ui/design-system/components/PropertyList/preview.html?raw';
import radio from '@crafter/ui/design-system/components/Radio/preview.html?raw';
import segmentedControl from '@crafter/ui/design-system/components/SegmentedControl/preview.html?raw';
import select from '@crafter/ui/design-system/components/Select/preview.html?raw';
import sheet from '@crafter/ui/design-system/components/Sheet/preview.html?raw';
import shell from '@crafter/ui/design-system/components/Shell/preview.html?raw';
import sourceMark from '@crafter/ui/design-system/components/SourceMark/preview.html?raw';
import table from '@crafter/ui/design-system/components/Table/preview.html?raw';
import tabs from '@crafter/ui/design-system/components/Tabs/preview.html?raw';
import textField from '@crafter/ui/design-system/components/TextField/preview.html?raw';
import tickBox from '@crafter/ui/design-system/components/TickBox/preview.html?raw';
import titleBlock from '@crafter/ui/design-system/components/TitleBlock/preview.html?raw';
import tooltip from '@crafter/ui/design-system/components/Tooltip/preview.html?raw';
import viewer from '@crafter/ui/design-system/components/Viewer/preview.html?raw';
import writingLine from '@crafter/ui/design-system/components/WritingLine/preview.html?raw';

export const previewHtml: Readonly<Record<string, string>> = {
  Badge: badge,
  Button: button,
  Checkbox: checkbox,
  Dialog: dialog,
  DraftMark: draftMark,
  EmptyState: emptyState,
  FileField: fileField,
  GrainMark: grainMark,
  IconButton: iconButton,
  Labels: labels,
  Legend: legend,
  Link: link,
  MaterialPicker: materialPicker,
  MissingValue: missingValue,
  Notice: notice,
  Panel: panel,
  PaperTable: paperTable,
  PartPreview: partPreview,
  PropertyList: propertyList,
  Radio: radio,
  SegmentedControl: segmentedControl,
  Select: select,
  Sheet: sheet,
  Shell: shell,
  SourceMark: sourceMark,
  Table: table,
  Tabs: tabs,
  TextField: textField,
  TickBox: tickBox,
  TitleBlock: titleBlock,
  Tooltip: tooltip,
  Viewer: viewer,
  WritingLine: writingLine,
};
