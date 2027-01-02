import type { FeatureTableView } from "@vitnode/api/features/client";
import type { CartLine, ColumnSpec } from "@vitnode/api/features/columns";

import {
  ShoppingCartSimpleIcon,
  SignInIcon,
  TrashIcon,
} from "@phosphor-icons/react/ssr";
import { sum } from "@vitnode/api/features/columns";
import React from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  useDialog,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "@/components/ui/number-field";
import { SlidingNumber } from "@/components/ui/sliding-number";
import { useLocalStorage } from "@/hooks/use-local-storage";

import type { AnyRow, FeatureTable } from "./types";

import { Money } from "./cart-lines";
import { useFeatureView, useViewer } from "./context";
import { SignInLink } from "./controls";
import { useFeatureRequest, usePreview } from "./data";
import { FeatureForm } from "./form";
import {
  cartColumnOf,
  fieldOf,
  hasPassed,
  priceColumnOf,
  titleOf,
} from "./values";

interface Cart {
  /** The column with the price of what is in it. */
  price?: ColumnSpec;
  column: ColumnSpec & { label: string };
  /** The `cart()` column. */
  key: string;
  /** The table a checkout adds a row to. */
  name: string;
  view: FeatureTableView;
}

const NOTHING: readonly CartLine[] = [];

/** The tables with a `cart()`, all of them or those that take rows of `of`. */
export const useCarts = (of?: string): Cart[] => {
  const { tables } = useFeatureView();

  return Object.entries(tables).flatMap(([name, view]) => {
    const key = cartColumnOf(view);
    const column = key === undefined ? undefined : view.columns[key];

    return key !== undefined && column && (of === undefined || column.of === of)
      ? [{ column, key, name, price: priceColumnOf(tables, column), view }]
      : [];
  });
};

/** What the visitor put in a cart, kept in this browser until they check out. */
const useCartLines = ({ name }: Pick<Cart, "name">) => {
  const feature = useFeatureView().name;
  const [lines, setLines, clear] = useLocalStorage(
    `vitnode_cart:${feature}:${name}`,
    NOTHING,
  );

  return {
    clear,
    lines,
    /** Sets how many of one there are; none takes it out. */
    put: (line: CartLine) => {
      setLines(previous => {
        const isIn = previous.some(({ id }) => id === line.id);
        if (line.quantity < 1)
          return previous.filter(({ id }) => id !== line.id);

        return isIn
          ? previous.map(other => (other.id === line.id ? line : other))
          : [...previous, line];
      });
    },
  };
};

const Quantity = ({
  line,
  max,
  onChange,
}: {
  line: CartLine;
  max: number;
  onChange: (quantity: number) => void;
}) => {
  const t = useTranslations("core.features.cart");

  return (
    <NumberField
      className="w-28 shrink-0"
      max={max}
      min={1}
      onValueChange={value => {
        if (value !== null) onChange(value);
      }}
      size="sm"
      value={line.quantity}
    >
      <NumberFieldGroup>
        <NumberFieldInput aria-label={t("quantity", { title: line.name })} />
        <NumberFieldDecrement />
        <NumberFieldIncrement />
      </NumberFieldGroup>
    </NumberField>
  );
};

/** The button that puts a row in a cart; afterwards, how many of it there are. */
export const AddToCart = ({
  cart,
  row,
  table,
}: {
  cart: Cart;
  row: AnyRow;
  table: FeatureTable;
}) => {
  const t = useTranslations("core.features.cart");
  const feature = useFeatureView();
  const { lines, put } = useCartLines(cart);
  const { column } = cart;
  const isOffered =
    Object.entries(column.where ?? {}).every(
      ([key, value]) => fieldOf(row, key) === value,
    ) && !hasPassed(feature, column, row);
  if (!isOffered) return null;
  const left = column.stock === undefined ? null : fieldOf(row, column.stock);
  const line = lines.find(({ id }) => id === row.id);
  if (typeof left === "number" && left < 1) {
    return <Badge variant="outline">{t("sold_out")}</Badge>;
  }
  const max = Math.min(
    column.max ?? 99,
    typeof left === "number" ? left : Infinity,
  );
  const fresh: CartLine = {
    id: row.id,
    name: titleOf(feature, table.name, row),
    price:
      column.price === undefined ? null : Number(fieldOf(row, column.price)),
    quantity: 1,
  };
  if (line) {
    return (
      <Quantity
        line={{ ...fresh, quantity: line.quantity }}
        max={max}
        onChange={quantity => put({ ...fresh, quantity })}
      />
    );
  }

  return (
    <Button onClick={() => put(fresh)} size="sm">
      <ShoppingCartSimpleIcon aria-hidden />
      {t("add")}
    </Button>
  );
};

/** The lines of a cart that is being filled, each with how many and a way out. */
const EditableLines = ({
  cart,
  lines,
  onChange,
}: {
  cart: Cart;
  lines: readonly CartLine[];
  onChange: (line: CartLine) => void;
}) => {
  const t = useTranslations("core.features.cart");

  return (
    <ul className="divide-y">
      {lines.map(line => (
        <li
          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-3 text-sm first:pt-0"
          key={line.id}
        >
          <div className="min-w-32 flex-1">
            <p className="font-medium wrap-break-word">{line.name}</p>
            {line.price !== null && (
              <p className="text-muted-foreground tabular-nums">
                <Money amount={line.price * line.quantity} price={cart.price} />
              </p>
            )}
          </div>
          <div className="flex items-center gap-1">
            <Quantity
              line={line}
              max={cart.column.max ?? 99}
              onChange={quantity => onChange({ ...line, quantity })}
            />
            <Button
              aria-label={t("remove", { title: line.name })}
              onClick={() => onChange({ ...line, quantity: 0 })}
              size="icon-sm"
              variant="ghost"
            >
              <TrashIcon aria-hidden />
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
};

/** What the visitor wants, the form that orders it, and what it costs. */
const Checkout = ({ cart }: { cart: Cart }) => {
  const t = useTranslations("core.features");
  const feature = useFeatureView();
  const viewer = useViewer();
  const request = useFeatureRequest(feature.name);
  const { clear, lines, put } = useCartLines(cart);
  const { setIsDirty, setOpen } = useDialog();
  const { key, name, view } = cart;
  const table = { feature: feature.name, name };
  const sent = React.useMemo(
    () => ({ [key]: lines.map(({ id, quantity }) => ({ id, quantity })) }),
    [key, lines],
  );
  const fields = React.useMemo(
    () => view.createFields.filter(field => field !== key),
    [key, view],
  );
  const needsAccount = viewer === null && !view.guests;
  const { data } = usePreview(table, needsAccount ? null : sent);
  const problem = data?.problems[key];
  if (lines.length === 0) {
    return (
      <Empty className="p-4">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ShoppingCartSimpleIcon aria-hidden weight="duotone" />
          </EmptyMedia>
          <EmptyTitle>{t("cart.empty")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  }
  // Prices of now, where the server has said them already.
  const priced = lines.map(line => {
    const current = data?.lines.find(({ id }) => id === line.id);

    return current ? { ...current, quantity: line.quantity } : line;
  });
  const isPriced = cart.column.price !== undefined;
  const hasOwnTotal = Object.values(view.columns).some(
    ({ computed, currency }) => computed === true && currency !== undefined,
  );
  const sumOfLines = isPriced && (!hasOwnTotal || needsAccount) && (
    <p className="flex justify-between gap-3 font-semibold">
      <span>{t("cart.total")}</span>
      <span className="tabular-nums">
        <Money amount={sum(priced)} price={cart.price} />
      </span>
    </p>
  );

  return (
    <div className="flex flex-col gap-4">
      <EditableLines cart={cart} lines={priced} onChange={put} />
      {problem !== undefined && (
        <p className="text-destructive text-sm" role="alert">
          {problem}
        </p>
      )}
      {needsAccount ? (
        <>
          {sumOfLines}
          <SignInLink>
            <SignInIcon aria-hidden />
            {t("cart.sign_in")}
          </SignInLink>
        </>
      ) : (
        <FeatureForm
          fields={fields}
          onSubmit={async (values, captchaToken) => {
            await request(
              "post",
              `/${name}`,
              { ...values, ...sent },
              captchaToken,
            );
            toast.success(t("cart.sent"), { description: t("cart.sent_desc") });
            clear();
            setIsDirty?.(false);
            setOpen?.(false);
          }}
          preview={{ fixed: sent, table }}
          submitLabel={view.labels.create ?? t("cart.checkout")}
          summary={sumOfLines}
          table={view}
        />
      )}
    </div>
  );
};

/** The cart of a page with things to order, and the checkout in it. */
export const CartButtons = () => {
  const carts = useCarts().filter(({ view }) => view.create !== "staff");

  return carts.map(cart => <CartButton cart={cart} key={cart.name} />);
};

const CartButton = ({ cart }: { cart: Cart }) => {
  const t = useTranslations("core.features.cart");
  const { lines } = useCartLines(cart);
  const count = lines.reduce((total, { quantity }) => total + quantity, 0);

  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button data-feature-cart="" variant="outline">
            <ShoppingCartSimpleIcon aria-hidden />
            {t("title")}
            {count > 0 && (
              <Badge className="tabular-nums" variant="secondary">
                <SlidingNumber value={count} />
              </Badge>
            )}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <Checkout cart={cart} />
      </DialogContent>
    </Dialog>
  );
};
