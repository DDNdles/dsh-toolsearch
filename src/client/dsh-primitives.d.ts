declare module '@deepseek-ai/dsh-client-ui-primitives' {
  import type {
    ButtonHTMLAttributes,
    ForwardRefExoticComponent,
    InputHTMLAttributes,
    JSX,
    ReactNode,
    RefAttributes,
    RefObject,
  } from 'react';

  export interface IconProps {
    size?: number;
    className?: string;
    'aria-hidden'?: boolean | 'true' | 'false';
  }

  export type IconComponent = (props: IconProps) => JSX.Element;

  export const IconChevronDownOutlineRegular: IconComponent;
  export const IconPlusOutlineRegular: IconComponent;
  export const IconSearchOutlineMedium: IconComponent;
  export const IconSearchOutlineRegular: IconComponent;
  export const IconWarningOutlineRegular: IconComponent;

  export type ButtonVariant = 'primary' | 'ghost' | 'outline' | 'toolbar';

  export const Button: ForwardRefExoticComponent<
    {
      variant?: ButtonVariant;
      size?: 'md' | 'sm';
      icon?: ReactNode;
      className?: string | undefined;
      children?: ReactNode;
    } & ButtonHTMLAttributes<HTMLButtonElement> &
      RefAttributes<HTMLButtonElement>
  >;

  export const Input: ForwardRefExoticComponent<
    {
      icon?: ReactNode;
      className?: string;
    } & InputHTMLAttributes<HTMLInputElement> &
      RefAttributes<HTMLInputElement>
  >;

  export function Switch(props: {
    checked: boolean;
    onChange: (next: boolean) => void;
    label: string;
    disabled?: boolean;
    title?: string | undefined;
    className?: string | undefined;
  }): JSX.Element;

  export interface MenuItem {
    id: string;
    label: ReactNode;
    disabled?: boolean;
    shortcut?: {
      keys: readonly string[];
      aria?: string | undefined;
    };
    icon?: ReactNode;
    danger?: boolean;
    submenu?: readonly MenuEntry[];
  }

  export interface MenuSeparator {
    type: 'separator';
    id: string;
  }

  export interface MenuLabel {
    type: 'label';
    id: string;
    text: string;
  }

  export type MenuEntry = MenuItem | MenuSeparator | MenuLabel;

  export function Menu(props: {
    open: boolean;
    anchor: ReactNode;
    items?: readonly MenuEntry[];
    children?: ReactNode;
    selectedId?: string | undefined;
    selectedIds?: readonly string[] | undefined;
    onSelect?: (id: string) => void;
    onClose: () => void;
    align?: 'start' | 'end';
    side?: 'bottom' | 'top' | 'right';
    portal?: boolean;
    dense?: boolean;
    compact?: boolean;
    autoFocus?: boolean;
    selection?: 'check' | 'fill';
    anchorRef?: RefObject<HTMLElement | null> | undefined;
    minWidthFromAnchor?: boolean;
    className?: string | undefined;
    listClassName?: string | undefined;
  }): JSX.Element;

  export function Pill(
    props: {
      active?: boolean;
      className?: string | undefined;
      children?: ReactNode;
    } & ButtonHTMLAttributes<HTMLButtonElement>,
  ): JSX.Element;

  export interface SegmentedControlOption<Value extends string = string> {
    value: Value;
    label: string;
    disabled?: boolean;
    title?: string;
  }

  export function SegmentedControl<Value extends string>(props: {
    id: string;
    value: Value;
    options: readonly SegmentedControlOption<Value>[];
    onChange: (next: Value) => void;
    label: string;
    disabled?: boolean;
    className?: string | undefined;
  }): JSX.Element;

  export type TagTone =
    | 'outline'
    | 'solid'
    | 'neutral'
    | 'quiet'
    | 'success'
    | 'info'
    | 'warning'
    | 'danger';

  export function Tag(props: {
    tone?: TagTone;
    className?: string | undefined;
    children?: ReactNode;
  }): JSX.Element;

  export function HoverCard(
    props: {
      anchor: ReactNode;
      inline?: boolean;
      fitContent?: boolean;
      content: ReactNode;
      openDelayMs?: number;
      disabled?: boolean;
      grouped?: boolean;
      variant?: 'compact' | 'preview';
      widthAnchorRef?: RefObject<HTMLElement | null>;
    } & (
      | { copyText?: string | undefined; copyLabel: string; copiedLabel: string }
      | { copyText?: undefined; copyLabel?: string; copiedLabel?: string }
    ),
  ): JSX.Element;

  export function HoverCardGroup(props: {
    children: ReactNode;
    className?: string | undefined;
    as?: 'div' | 'span';
  }): JSX.Element;
}
