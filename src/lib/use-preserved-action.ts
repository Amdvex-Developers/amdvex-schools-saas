"use client";

import {
  useActionState,
  useRef,
  useTransition,
  type FormEvent,
} from "react";

/**
 * Wraps React 19 `useActionState` with `onSubmit` + `startTransition` so native
 * `<form action={...}>` automatic DOM resets never wipe out user-typed inputs on
 * validation or server errors. Call `formRef.current?.reset()` explicitly on success
 * when desired (e.g., create forms).
 */
export function usePreservedAction<State>(
  action: (state: Awaited<State>, payload: FormData) => State | Promise<State>,
  initialState: Awaited<State>
) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, dispatch, actionPending] = useActionState<State, FormData>(
    action,
    initialState
  );
  const [transitionPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => {
      dispatch(formData);
    });
  }

  return {
    formRef,
    state,
    pending: actionPending || transitionPending,
    handleSubmit,
  };
}
