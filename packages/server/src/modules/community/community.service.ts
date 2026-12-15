import { Injectable, BadRequestError, NotFoundError, ForbiddenError } from '@vadi/core';
import { MongoService } from '@vadi/mongodb';
import { ObjectId } from 'mongodb';
import type { AuthUser } from '../../common/decorators.js';
import type { CommunityComment, CommunityPost } from '../../common/models.js';

@Injectable()
export class CommunityService {
  constructor(private readonly mongo: MongoService) {}

  async listPosts(query: {
    boardType?: string;
    vehicleCode?: string;
    search?: string;
    sortBy?: string;
    page?: number;
    limit?: number;
  }) {
    const filter: Record<string, any> = {};
    if (query.boardType && query.boardType !== 'all') filter.boardType = query.boardType;
    if (query.vehicleCode) filter.vehicleCode = query.vehicleCode;
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ title: rx }, { content: rx }, { tags: rx }, { authorNickname: rx }];
    }

    const sortMap: Record<string, Record<string, 1 | -1>> = {
      newest: { createdAt: -1 },
      oldest: { createdAt: 1 },
      likes: { likesCount: -1, createdAt: -1 },
      comments: { commentsCount: -1, createdAt: -1 },
    };
    const sort = sortMap[query.sortBy || 'newest'] || sortMap.newest;
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(50, Math.max(1, query.limit || 12));

    const col = this.mongo.getCollection<CommunityPost>('community_posts');
    const [items, total] = await Promise.all([
      col.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).toArray(),
      col.countDocuments(filter),
    ]);

    return {
      items: items.map((p) => ({
        id: p._id!.toHexString(),
        ...p,
        userId: p.userId.toHexString(),
        stationId: p.stationId ? p.stationId.toHexString() : null,
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getPost(id: string) {
    if (!ObjectId.isValid(id)) throw new BadRequestError('유효하지 않은 게시글 ID입니다.');
    const col = this.mongo.getCollection<CommunityPost>('community_posts');
    const post = await col.findOne({ _id: new ObjectId(id) });
    if (!post) throw new NotFoundError('게시글을 찾을 수 없습니다.');
    await col.updateOne({ _id: post._id }, { $inc: { viewsCount: 1 } });
    return {
      id: post._id!.toHexString(),
      ...post,
      viewsCount: (post.viewsCount || 0) + 1,
      userId: post.userId.toHexString(),
      stationId: post.stationId ? post.stationId.toHexString() : null,
    };
  }

  async createPost(body: any, user: AuthUser) {
    const title = (body.title || '').trim();
    const content = (body.content || '').trim();
    if (!title || !content) throw new BadRequestError('제목과 내용을 입력해 주세요.');

    const boardType = body.boardType || 'vehicle_lounge';
    if (boardType === 'notice' && user.role !== 'admin') {
      throw new ForbiddenError('공지사항은 관리자만 작성할 수 있습니다.');
    }

    const now = new Date();
    const doc: CommunityPost = {
      userId: new ObjectId(user.sub),
      authorNickname: user.nickname,
      authorRole: user.role,
      boardType,
      vehicleCode: body.vehicleCode || null,
      stationId: body.stationId && ObjectId.isValid(body.stationId) ? new ObjectId(body.stationId) : null,
      stationName: body.stationName || null,
      title,
      content,
      tags: Array.isArray(body.tags)
        ? body.tags
        : typeof body.tags === 'string'
          ? body.tags.split(',').map((s: string) => s.trim()).filter(Boolean)
          : [],
      likeUserIds: [],
      likesCount: 0,
      commentsCount: 0,
      viewsCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    const res = await this.mongo.getCollection<CommunityPost>('community_posts').insertOne(doc);
    return { id: res.insertedId.toHexString(), ...doc };
  }

  async deletePost(id: string, user: AuthUser) {
    if (!ObjectId.isValid(id)) throw new BadRequestError('유효하지 않은 게시글 ID입니다.');
    const col = this.mongo.getCollection<CommunityPost>('community_posts');
    const post = await col.findOne({ _id: new ObjectId(id) });
    if (!post) throw new NotFoundError('게시글을 찾을 수 없습니다.');
    if (post.userId.toHexString() !== user.sub && user.role !== 'admin') {
      throw new ForbiddenError('삭제 권한이 없습니다.');
    }
    await col.deleteOne({ _id: post._id });
    await this.mongo.getCollection<CommunityComment>('community_comments').deleteMany({ postId: post._id });
    return { ok: true };
  }

  async toggleLike(id: string, user: AuthUser) {
    if (!ObjectId.isValid(id)) throw new BadRequestError('유효하지 않은 게시글 ID입니다.');
    const col = this.mongo.getCollection<CommunityPost>('community_posts');
    const post = await col.findOne({ _id: new ObjectId(id) });
    if (!post) throw new NotFoundError('게시글을 찾을 수 없습니다.');

    const liked = (post.likeUserIds || []).includes(user.sub);
    const nextLikes = liked
      ? post.likeUserIds.filter((uid) => uid !== user.sub)
      : [...(post.likeUserIds || []), user.sub];
    await col.updateOne(
      { _id: post._id },
      { $set: { likeUserIds: nextLikes, likesCount: nextLikes.length, updatedAt: new Date() } },
    );
    return { liked: !liked, likesCount: nextLikes.length };
  }

  async listComments(postId: string, page = 1, limit = 10, sortBy = 'oldest') {
    if (!ObjectId.isValid(postId)) throw new BadRequestError('유효하지 않은 게시글 ID입니다.');
    const p = Math.max(1, page);
    const l = Math.min(50, Math.max(1, limit));
    const sort: Record<string, 1 | -1> = sortBy === 'newest' ? { createdAt: -1 } : { createdAt: 1 };
    const col = this.mongo.getCollection<CommunityComment>('community_comments');
    const filter = { postId: new ObjectId(postId) };

    const [items, total] = await Promise.all([
      col.find(filter).sort(sort).skip((p - 1) * l).limit(l).toArray(),
      col.countDocuments(filter),
    ]);
    return {
      items: items.map((c) => ({
        id: c._id!.toHexString(),
        ...c,
        postId: c.postId.toHexString(),
        userId: c.userId.toHexString(),
      })),
      total,
      page: p,
      limit: l,
      totalPages: Math.max(1, Math.ceil(total / l)),
    };
  }

  async createComment(postId: string, contentRaw: string, user: AuthUser) {
    if (!ObjectId.isValid(postId)) throw new BadRequestError('유효하지 않은 게시글 ID입니다.');
    const content = (contentRaw || '').trim();
    if (!content) throw new BadRequestError('댓글 내용을 입력해 주세요.');

    const pid = new ObjectId(postId);
    const postCol = this.mongo.getCollection<CommunityPost>('community_posts');
    const post = await postCol.findOne({ _id: pid });
    if (!post) throw new NotFoundError('게시글을 찾을 수 없습니다.');

    const doc: CommunityComment = {
      postId: pid,
      userId: new ObjectId(user.sub),
      authorNickname: user.nickname,
      authorRole: user.role,
      content,
      createdAt: new Date(),
    };
    const res = await this.mongo.getCollection<CommunityComment>('community_comments').insertOne(doc);
    await postCol.updateOne({ _id: pid }, { $inc: { commentsCount: 1 } });
    return { id: res.insertedId.toHexString(), ...doc, postId };
  }
}
