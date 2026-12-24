import {
  PULL_REFRESH_DISTANCE,
  PULL_REFRESH_MESSAGE_TYPE,
  PULL_TO_REFRESH_SCRIPT,
} from '../src/services/pullToRefreshScript';

type Listener = (event: any) => void;

interface FakeElement {
  nodeType: number;
  scrollTop: number;
  parentNode: FakeElement | null;
  style: Record<string, string>;
}

const element = (overrides: Partial<FakeElement> = {}): FakeElement => ({
  nodeType: 1,
  scrollTop: 0,
  parentNode: null,
  style: {},
  ...overrides,
});

const setup = () => {
  const listeners: Record<string, Listener> = {};
  const posted: string[] = [];
  const html = element();
  const body = element({parentNode: html});
  const fakeWindow: any = {
    scrollY: 0,
    addEventListener: (name: string, listener: Listener) => {
      listeners[name] = listener;
    },
    getComputedStyle: (el: FakeElement) => el.style,
    ReactNativeWebView: {postMessage: (message: string) => posted.push(message)},
  };
  const fakeDocument = {documentElement: html, body};

  // eslint-disable-next-line no-new-func
  new Function('window', 'document', PULL_TO_REFRESH_SCRIPT)(fakeWindow, fakeDocument);

  const drag = (target: FakeElement, distance: number, moveExtras: object = {}) => {
    listeners.touchstart({touches: [{clientY: 10}], target});
    listeners.touchmove({touches: [{clientY: 10 + distance}], target, ...moveExtras});
    listeners.touchend({});
  };

  return {fakeWindow, html, body, posted, drag};
};

describe('Android pull-to-refresh script', () => {
  it('asks for a reload after a long drag down from the top', () => {
    const {body, posted, drag} = setup();
    drag(element({parentNode: body}), PULL_REFRESH_DISTANCE + 1);
    expect(posted).toEqual([JSON.stringify({type: PULL_REFRESH_MESSAGE_TYPE})]);
  });

  it('ignores short drags', () => {
    const {body, posted, drag} = setup();
    drag(element({parentNode: body}), PULL_REFRESH_DISTANCE - 1);
    expect(posted).toEqual([]);
  });

  it('ignores drags when the page or a container under the finger is scrolled', () => {
    const scrolledPage = setup();
    scrolledPage.fakeWindow.scrollY = 40;
    scrolledPage.drag(element({parentNode: scrolledPage.body}), 400);
    expect(scrolledPage.posted).toEqual([]);

    const scrolledList = setup();
    const list = element({parentNode: scrolledList.body, scrollTop: 12});
    scrolledList.drag(element({parentNode: list}), 400);
    expect(scrolledList.posted).toEqual([]);
  });

  it('leaves maps, canvases and sites with their own handling alone', () => {
    const map = setup();
    map.drag(element({parentNode: map.body, style: {touchAction: 'none'}}), 400);
    expect(map.posted).toEqual([]);

    const cancelled = setup();
    cancelled.drag(element({parentNode: cancelled.body}), 400, {defaultPrevented: true});
    expect(cancelled.posted).toEqual([]);

    const ownRefresh = setup();
    ownRefresh.body.style.overscrollBehaviorY = 'contain';
    ownRefresh.drag(element({parentNode: ownRefresh.body}), 400);
    expect(ownRefresh.posted).toEqual([]);
  });
});
