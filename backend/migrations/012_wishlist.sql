-- The wishlist (D24): things to buy one day. They are not expenses and do not change the budget.
create table wishlist (
    user_id      uuid     not null references users (id) on delete cascade,
    id           uuid     not null,
    name         text     not null check (char_length(name) between 1 and 60),
    price_agorot bigint   not null check (price_agorot between 1 and 1000000000),
    category     text     not null check (category ~ '^[a-z0-9_-]{1,40}$'),
    priority     smallint not null check (priority between 1 and 3),
    notify       boolean  not null default true,
    image        text     check (char_length(image) <= 24000 and image like 'data:image/%'),
    primary key (user_id, id)
);
