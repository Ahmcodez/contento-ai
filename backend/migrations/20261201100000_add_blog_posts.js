// The blog. Posts are written in Markdown and stored as such; the website renders them.
// status + published_at together decide visibility: a post is public only when it is
// 'published' AND its published_at is not in the future, which is also how a post is scheduled.
exports.up = async function up(knex) {
  await knex.schema.createTable('blog_posts', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.string('slug', 100).notNullable().unique();
    t.string('title', 200).notNullable();
    t.string('excerpt', 400).notNullable().defaultTo('');
    t.text('content_md').notNullable().defaultTo('');
    // What search engines show. Falls back to title / excerpt when empty.
    t.string('meta_title', 120);
    t.string('meta_description', 200);
    t.string('primary_keyword', 120);
    t.jsonb('keywords').notNullable().defaultTo('[]');
    t.string('cover_image_url', 500);
    t.string('cover_image_alt', 200);
    t.string('author_name', 80).notNullable().defaultTo('The Contento Team');
    t.string('status', 20).notNullable().defaultTo('draft');
    t.timestamp('published_at', { useTz: true });
    t.integer('reading_time_minutes').notNullable().defaultTo(1);
    t.timestamps(true, true);
    t.index(['status', 'published_at']);
  });
  await knex.raw("ALTER TABLE blog_posts ADD CONSTRAINT blog_posts_status_check CHECK (status IN ('draft', 'published'))");
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('blog_posts');
};
