export const CHANGE_POSITION_CONNECTION_ERROR = "Mất kết nối, thử lại sau";

export type ChangePositionWaitState = {
  clientMsgId: string | null;
  waiting: boolean;
  error: string | null;
};

export function changePositionStateAfterSocketClose(state: ChangePositionWaitState): ChangePositionWaitState {
  if (!state.waiting || state.clientMsgId === null) return state;
  return { clientMsgId: null, waiting: false, error: CHANGE_POSITION_CONNECTION_ERROR };
}
