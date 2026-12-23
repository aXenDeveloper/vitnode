ALTER TABLE "newsroom_articles" DROP CONSTRAINT "newsroom_articles_category_newsroom_categories_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_bulletins_translations" DROP CONSTRAINT "newsroom_bulletins_translations_kgMZwrpzwwU7_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_comments" DROP CONSTRAINT "newsroom_comments_article_newsroom_articles_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_events" DROP CONSTRAINT "newsroom_events_primaryTag_newsroom_tags_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_events" DROP CONSTRAINT "newsroom_events_category_newsroom_categories_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_events_gallery" DROP CONSTRAINT "newsroom_events_gallery_itemId_newsroom_events_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_events_related_events" DROP CONSTRAINT "newsroom_events_related_events_itemId_newsroom_events_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_events_related_events" DROP CONSTRAINT "newsroom_events_related_events_0xHNSLM3JAJj_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_events_sessions" DROP CONSTRAINT "newsroom_events_sessions_itemId_newsroom_events_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_events_tags" DROP CONSTRAINT "newsroom_events_tags_itemId_newsroom_events_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_events_tags" DROP CONSTRAINT "newsroom_events_tags_relatedItemId_newsroom_tags_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_events_translations" DROP CONSTRAINT "newsroom_events_translations_itemId_newsroom_events_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_explainers_categories" DROP CONSTRAINT "newsroom_explainers_categories_9dOmLv3k6xDX_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_explainers_categories" DROP CONSTRAINT "newsroom_explainers_categories_mnxKvproEUm5_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_explainers_faq" DROP CONSTRAINT "newsroom_explainers_faq_itemId_newsroom_explainers_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_explainers_related_explainers" DROP CONSTRAINT "newsroom_explainers_related_explainers_TFvIU3TogSGy_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_explainers_related_explainers" DROP CONSTRAINT "newsroom_explainers_related_explainers_74JhaXF5PsDV_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_explainers_tags" DROP CONSTRAINT "newsroom_explainers_tags_itemId_newsroom_explainers_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_explainers_tags" DROP CONSTRAINT "newsroom_explainers_tags_relatedItemId_newsroom_tags_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_explainers_translations" DROP CONSTRAINT "newsroom_explainers_translations_hcPB0jdTm8MV_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_stories" DROP CONSTRAINT "newsroom_stories_category_newsroom_categories_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_stories_gallery" DROP CONSTRAINT "newsroom_stories_gallery_itemId_newsroom_stories_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_tags" DROP CONSTRAINT "newsroom_tags_category_newsroom_categories_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_tags_related_tags" DROP CONSTRAINT "newsroom_tags_related_tags_itemId_newsroom_tags_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_tags_related_tags" DROP CONSTRAINT "newsroom_tags_related_tags_relatedItemId_newsroom_tags_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_tags_translations" DROP CONSTRAINT "newsroom_tags_translations_itemId_newsroom_tags_id_fkey";--> statement-breakpoint
ALTER TABLE "newsroom_corrections" DROP CONSTRAINT "newsroom_corrections_articleId_newsroom_articles_id_fkey";--> statement-breakpoint
DROP TABLE "newsroom_articles";--> statement-breakpoint
DROP TABLE "newsroom_bulletins";--> statement-breakpoint
DROP TABLE "newsroom_bulletins_translations";--> statement-breakpoint
DROP TABLE "newsroom_categories";--> statement-breakpoint
DROP TABLE "newsroom_comments";--> statement-breakpoint
DROP TABLE "newsroom_events";--> statement-breakpoint
DROP TABLE "newsroom_events_gallery";--> statement-breakpoint
DROP TABLE "newsroom_events_related_events";--> statement-breakpoint
DROP TABLE "newsroom_events_sessions";--> statement-breakpoint
DROP TABLE "newsroom_events_tags";--> statement-breakpoint
DROP TABLE "newsroom_events_translations";--> statement-breakpoint
DROP TABLE "newsroom_explainers";--> statement-breakpoint
DROP TABLE "newsroom_explainers_categories";--> statement-breakpoint
DROP TABLE "newsroom_explainers_faq";--> statement-breakpoint
DROP TABLE "newsroom_explainers_related_explainers";--> statement-breakpoint
DROP TABLE "newsroom_explainers_tags";--> statement-breakpoint
DROP TABLE "newsroom_explainers_translations";--> statement-breakpoint
DROP TABLE "newsroom_letters";--> statement-breakpoint
DROP TABLE "newsroom_pages";--> statement-breakpoint
DROP TABLE "newsroom_stories";--> statement-breakpoint
DROP TABLE "newsroom_stories_gallery";--> statement-breakpoint
DROP TABLE "newsroom_tags";--> statement-breakpoint
DROP TABLE "newsroom_tags_related_tags";--> statement-breakpoint
DROP TABLE "newsroom_tags_translations";--> statement-breakpoint
DROP TABLE "payments_demo_purchases";--> statement-breakpoint
DROP TABLE "newsroom_corrections";