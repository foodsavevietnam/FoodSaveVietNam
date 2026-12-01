import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { CartData, CartItemRow } from "../types/api";
import {
  addCartItem,
  clearCart,
  getCart,
  removeCartItem,
  updateCartItem
} from "../services/cartOrderClient";
import { MobileApiError } from "../services/apiClient";

export interface CartContextValue {
  cart: CartData;
  items: CartItemRow[];
  itemCount: number;
  subtotalCents: number;
  loading: boolean;
  mutating: boolean;
  error: string | null;
  refreshCart: () => Promise<CartData | null>;
  addItem: (productId: string, quantity?: number) => Promise<void>;
  updateItem: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clear: () => Promise<void>;
}

const EMPTY_CART: CartData = {
  items: [],
  subtotal_cents: 0,
  store_id: null
};

const CartContext = createContext<CartContextValue | null>(null);

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof MobileApiError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export interface CartProviderProps {
  children: React.ReactNode;
  autoLoad?: boolean;
}

export function CartProvider({ children, autoLoad = true }: CartProviderProps): React.JSX.Element {
  const [cart, setCart] = useState<CartData>(EMPTY_CART);
  const [loading, setLoading] = useState<boolean>(false);
  const [mutating, setMutating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const refreshCart = useCallback(async (): Promise<CartData | null> => {
    setLoading(true);
    setError(null);
    try {
      const next = await getCart();
      setCart(next);
      return next;
    } catch (err) {
      setError(extractErrorMessage(err, "Không thể tải giỏ hàng. Vui lòng thử lại."));
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (autoLoad) {
      void refreshCart();
    }
  }, [autoLoad, refreshCart]);

  const addItem = useCallback(
    async (productId: string, quantity = 1): Promise<void> => {
      setMutating(true);
      setError(null);
      try {
        await addCartItem(productId, Math.max(1, Math.floor(quantity)));
        const next = await getCart();
        setCart(next);
      } catch (err) {
        const message = extractErrorMessage(err, "Không thể thêm sản phẩm vào giỏ hàng.");
        setError(message);
        throw err;
      } finally {
        setMutating(false);
      }
    },
    []
  );

  const updateItem = useCallback(async (itemId: string, quantity: number): Promise<void> => {
    setMutating(true);
    setError(null);
    try {
      if (quantity <= 0) {
        await removeCartItem(itemId);
      } else {
        await updateCartItem(itemId, Math.floor(quantity));
      }
      const next = await getCart();
      setCart(next);
    } catch (err) {
      const message = extractErrorMessage(err, "Không thể cập nhật số lượng sản phẩm.");
      setError(message);
      throw err;
    } finally {
      setMutating(false);
    }
  }, []);

  const removeItem = useCallback(async (itemId: string): Promise<void> => {
    setMutating(true);
    setError(null);
    try {
      await removeCartItem(itemId);
      const next = await getCart();
      setCart(next);
    } catch (err) {
      const message = extractErrorMessage(err, "Không thể xóa sản phẩm khỏi giỏ hàng.");
      setError(message);
      throw err;
    } finally {
      setMutating(false);
    }
  }, []);

  const clear = useCallback(async (): Promise<void> => {
    setMutating(true);
    setError(null);
    try {
      await clearCart();
      setCart(EMPTY_CART);
    } catch (err) {
      const message = extractErrorMessage(err, "Không thể xóa giỏ hàng.");
      setError(message);
      throw err;
    } finally {
      setMutating(false);
    }
  }, []);

  const itemCount = useMemo(
    () => cart.items.reduce((total, row) => total + row.quantity, 0),
    [cart.items]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      items: cart.items,
      itemCount,
      subtotalCents: cart.subtotal_cents,
      loading,
      mutating,
      error,
      refreshCart,
      addItem,
      updateItem,
      removeItem,
      clear
    }),
    [cart, itemCount, loading, mutating, error, refreshCart, addItem, updateItem, removeItem, clear]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart phải được sử dụng bên trong CartProvider.");
  }
  return ctx;
}
