// A user can now cancel a URL import while it is resolving, waiting for confirmation or
// downloading, so media_imports needs a CANCELLED state next to COMPLETED and FAILED.
const BEFORE = ['DETECTING_PROVIDER', 'FETCHING_METADATA', 'WAITING_CONFIRMATION', 'DOWNLOADING', 'VALIDATING_MEDIA', 'COMPLETED', 'FAILED'];
const AFTER = [...BEFORE, 'CANCELLED'];

const list = (states) => states.map((s) => `'${s}'`).join(', ');

async function setStateCheck(knex, states) {
  await knex.raw('ALTER TABLE media_imports DROP CONSTRAINT IF EXISTS media_imports_state_check');
  await knex.raw(`ALTER TABLE media_imports ADD CONSTRAINT media_imports_state_check CHECK (state IN (${list(states)}))`);
}

exports.up = async function up(knex) {
  await setStateCheck(knex, AFTER);
};

exports.down = async function down(knex) {
  // The old constraint doesn't know CANCELLED, so those rows become FAILED first.
  await knex('media_imports').where({ state: 'CANCELLED' }).update({ state: 'FAILED', error_message: 'Cancelled' });
  await setStateCheck(knex, BEFORE);
};
