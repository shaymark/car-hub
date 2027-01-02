// Serves CarHub APK downloads by redirecting (302) to GitHub Releases.
// Any request to /download/CarHub.apk, /download/CarHub-v2.46.apk (or older/unknown names)
// redirects to the matching GitHub Release asset (falling back to LATEST) so Git-to-Vercel
// deploys work cleanly with zero binary files or _parts in the repository.
// GET and HEAD only. The download counter is not touched here.
const GH_RELEASE = (tag, file) =>
  'https://github.com/shaymark/biobeat-pulse-android-auto/releases/download/' + tag + '/' + file;

const RELEASES = {
  'CarHub-v2.54.apk': {
    release: GH_RELEASE('v2.54', 'CarHub-v2.54.apk'),
    total: 8665496,
    sha: 'c54a7a81ee85d9909cdf7a2610d369ae3bfc9d27c865692620a08b09073ca42a',
  },
  'CarHub-v2.53.apk': {
    release: GH_RELEASE('v2.53', 'CarHub-v2.53.apk'),
    total: 8659048,
    sha: '87501aa3ade75f4aa0aefd811ba984821d25fae7163271e984d59694628b2a44',
  },
  'CarHub-v2.52.apk': {
    release: GH_RELEASE('v2.52', 'CarHub-v2.52.apk'),
    total: 8664912,
    sha: 'c0c33b20d82e49c1fd43a42715dfa26a4a999e10cadb410db633120b0c30f89a',
  },
  'CarHub-v2.51.apk': {
    release: GH_RELEASE('v2.51', 'CarHub-v2.51.apk'),
    total: 8639658,
    sha: 'fd9dca52b7cbd4a25bcea9f45e7d8795bcf176d093305fdae293dce76374927e',
  },
  'CarHub-v2.50.apk': {
    release: GH_RELEASE('v2.50', 'CarHub-v2.50.apk'),
    total: 8622718,
    sha: 'cf5a10b1338f01bd40fee2df129999ce190d837dc81431bcda19021573ea3ed2',
  },
  'CarHub-v2.49.apk': {
    release: GH_RELEASE('v2.49', 'CarHub-v2.49.apk'),
    total: 8622570,
    sha: '533a9e85368ed741dba935bca8e3f4e02083a69fc42e8eec9577bfdd3dd6bad9',
  },
  'CarHub-v2.48.apk': {
    release: GH_RELEASE('v2.48', 'CarHub-v2.48.apk'),
    total: 8587174,
    sha: '72db96b93ead58dc85ba6b61dcdda635fde9a3c46efc92fb8bdf47b31cd4d919',
  },
  'CarHub-v2.47.apk': {
    release: GH_RELEASE('v2.47', 'CarHub-v2.47.apk'),
    total: 8071053,
    sha: '0d3b7abfa5ae3c49a16689e0fcb21314d4c8d7c4195ee67b1b0f0203372f630a',
  },
  'CarHub-v2.46.apk': {
    release: GH_RELEASE('v2.46', 'CarHub-v2.46.apk'),
    total: 8049287,
    sha: 'd2423d6ef9456df8c8b266ba5173ae2a73adc8d85434a5feac45643ef476c6c1',
  },
  'CarHub-v2.45.apk': {
    release: GH_RELEASE('v2.45', 'CarHub-v2.45.apk'),
    total: 8016875,
    sha: 'fe58a489c009ea7acc7d3352c80c206cd01dba88b9ad65786032a5bb669fa56b',
  },
  'CarHub-v2.44.apk': {
    release: GH_RELEASE('v2.44', 'CarHub-v2.44.apk'),
    total: 8014735,
    sha: '405b46c75745e7ad8fa17c5efde8aa822992d33797ce7cc146d3c17ac8ac6203',
  },
  'CarHub-v2.43.apk': {
    release: GH_RELEASE('v2.43', 'CarHub-v2.43.apk'),
    total: 8014059,
    sha: '7876d388766ac5842ab7cfacd4440cb9a08bb512af196dee165f13de166bb168',
  },
  'CarHub-v2.42.apk': {
    release: GH_RELEASE('v2.42', 'CarHub-v2.42.apk'),
    total: 8010323,
    sha: '7503e3e84074372efad4b8a8cb58b599ff12d5698c23fc2c6fdfe1b6afe870f9',
  },
  'CarHub-v2.41.apk': {
    release: GH_RELEASE('v2.41', 'CarHub-v2.41.apk'),
    total: 8009995,
    sha: '5fa9c930ed4ca38adff8b171781286121deabdcd3a17c5f5b2b53e515d95744a',
  },
  'CarHub-v2.40.apk': {
    release: GH_RELEASE('v2.40', 'CarHub-v2.40.apk'),
    total: 8009763,
    sha: '483590c9895c296ebae8573873bdf581702d5b704b57a3c50294d62a93bd3f2b',
  },
  'CarHub-v2.39.apk': {
    release: GH_RELEASE('v2.39', 'CarHub-v2.39.apk'),
    total: 8006463,
    sha: '7fec75dfe745ed104a46b9f32477774cf341e1495f888a91bde5f27b0e007719',
  },
  'CarHub-v2.38.apk': {
    release: GH_RELEASE('v2.38', 'CarHub-v2.38.apk'),
    total: 8004160,
    sha: '805fe34c38560a6f6f41836a087c3bce8db7a2ac7d3f5b02f2bb60a016a2bdd6',
  },
  'CarHub-v2.37.apk': {
    release: GH_RELEASE('v2.37', 'CarHub-v2.37.apk'),
    total: 8001632,
    sha: 'ffc0eb4572baff4c3a74a285cfc913abfc66bf23e40bd65f9ae8e2f0188630f5',
  },
  'CarHub-v2.36.apk': {
    release: GH_RELEASE('v2.36', 'CarHub-v2.36.apk'),
    total: 7998604,
    sha: '3e1bf2ab81dc5ee3beee63362e81711c9e9067d5edcba19f52f45a4d8b42f523',
  },
  'CarHub-v2.35.apk': {
    release: GH_RELEASE('v2.35', 'CarHub-v2.35.apk'),
    total: 7807269,
    sha: 'f5d0fa0fe9422be20d6309f3c7b4832f2114020d5ab8cf24b0bbf33aae8765ed',
  },
};
const LATEST = 'CarHub-v2.54.apk';

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end();
    return;
  }
  const q = new URL(req.url, 'https://x').searchParams;
  const asked = q.get('name');
  const key = RELEASES[asked] ? asked : LATEST;
  const { release, total, sha } = RELEASES[key];
  res.statusCode = 302;
  res.setHeader('Location', release);
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.setHeader('X-APK-SHA256', sha);
  res.setHeader('X-APK-Size', String(total));
  res.setHeader('X-APK-Source', 'github-release');
  res.end();
};
