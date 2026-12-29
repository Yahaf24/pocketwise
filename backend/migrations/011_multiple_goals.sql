-- Several savings goals (D23). Only adds: the existing goal stays in `goals` with its savings, plan and rejections.
alter table goals add column colour text not null default '#4F46E5' check (colour ~ '^#[0-9A-Fa-f]{6}$');
alter table goals add column icon text not null default 'other' check (icon ~ '^[a-z]{1,20}$');
alter table goals add column priority integer not null default 0;

-- The other goals. An archived goal is kept, never removed.
create table extra_goals (
    user_id              uuid    not null references users (id) on delete cascade,
    id                   uuid    not null,
    name                 text    not null check (char_length(name) between 1 and 60),
    target_agorot        bigint  not null check (target_agorot between 1 and 1000000000),
    initial_saved_agorot bigint  not null default 0 check (initial_saved_agorot between 0 and 1000000000),
    deadline             date    not null,
    colour               text    not null check (colour ~ '^#[0-9A-Fa-f]{6}$'),
    icon                 text    not null check (icon ~ '^[a-z]{1,20}$'),
    priority             integer not null default 0,
    archived             boolean not null default false,
    primary key (user_id, id)
);

-- Each saving belongs to one goal only, so the same money is not counted for two goals.
create table extra_contributions (
    user_id       uuid   not null,
    goal_id       uuid   not null,
    id            uuid   not null,
    amount_agorot bigint not null check (amount_agorot between 1 and 1000000000),
    saved_on      date   not null,
    created_at    timestamptz not null default now(),
    primary key (user_id, id),
    foreign key (user_id, goal_id) references extra_goals (user_id, id) on delete cascade
);
