import { getImdbRating } from '../imdb';

function jsonResponse(data: unknown): Response {
  return {
    ok: true,
    json: async () => data,
  } as Response;
}

describe('getImdbRating', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('uses the IMDb suggestion ID for a Chinese title', async () => {
    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('media-imdb.com/suggestion')) {
        return jsonResponse({
          d: [{ id: 'tt1533117', l: 'Let the Bullets Fly', y: 2010 }],
        });
      }
      if (url.includes('omdbapi.com')) {
        return jsonResponse({
          Response: 'True',
          imdbRating: '7.3',
          imdbID: 'tt1533117',
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    global.fetch = fetchMock as typeof fetch;

    await expect(getImdbRating('让子弹飞-测试', '2010')).resolves.toEqual({
      imdbRating: '7.3',
      imdbID: 'tt1533117',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toContain('https://www.omdbapi.com/');
  });

  it('falls back to Cinemeta when OMDb has no usable rating', async () => {
    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('media-imdb.com/suggestion')) {
        return jsonResponse({
          d: [{ id: 'tt10919420', l: 'Squid Game', q: 'TV series' }],
        });
      }
      if (url.includes('omdbapi.com')) {
        return jsonResponse({ Response: 'False', Error: 'Invalid API key!' });
      }
      if (url.includes('/meta/series/tt10919420.json')) {
        return jsonResponse({ meta: { imdbRating: '7.9' } });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    global.fetch = fetchMock as typeof fetch;

    await expect(getImdbRating('鱿鱼游戏-测试')).resolves.toEqual({
      imdbRating: '7.9',
      imdbID: 'tt10919420',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
