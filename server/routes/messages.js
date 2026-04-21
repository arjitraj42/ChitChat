const express = require('express');
const prisma = require('../db');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/:conversationId', auth, async (req, res) => {
  try {
    const { conversationId } = req.params;

    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { members: true }
    });
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });

    if (!conversation.members.some(m => m.id === req.user.id)) {
      return res.status(403).json({ error: 'Not authorized' });
    }

    const msgs = await prisma.message.findMany({
      where: {
        roomId: conversationId,
        NOT: {
          deletedFor: {
            some: { id: req.user.id }
          }
        }
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
      include: {
        sender: {
          select: { id: true, username: true, name: true, avatar: true }
        }
      }
    });

    // Map properties back to Mongoose conventions for frontend
    const mapped = msgs.map(m => {
        const copy = { ...m, _id: m.id, senderId: { ...m.sender, _id: m.sender.id } };
        delete copy.sender;
        return copy;
    });

    res.json(mapped);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/:messageId', auth, async (req, res) => {
  try {
    const { messageId } = req.params;
    const { mode } = req.query; // 'me' or 'everyone'

    const msg = await prisma.message.findUnique({ where: { id: messageId }, include: { deletedFor: true } });
    if (!msg) return res.status(404).json({ error: 'Message not found' });

    let updatedMsg;
    if (mode === 'everyone') {
      if (msg.senderId !== req.user.id) {
        return res.status(403).json({ error: 'Not authorized to delete this message for everyone' });
      }
      updatedMsg = await prisma.message.update({
        where: { id: messageId },
        data: {
            isDeleted: true,
            content: 'This message was deleted',
            type: 'text',
            fileUrl: null
        }
      });
    } else {
      updatedMsg = await prisma.message.update({
        where: { id: messageId },
        data: {
            deletedFor: {
                connect: { id: req.user.id }
            }
        }
      });
    }

    if (req.io && req.socketService) {
      if (mode === 'everyone') {
        const conversation = await prisma.conversation.findUnique({
            where: { id: msg.roomId },
            include: { members: true }
        });
        if (conversation) {
          conversation.members.forEach(member => {
            req.socketService.emitToUser(member.id, 'message:delete', {
              messageId,
              conversationId: msg.roomId
            });
          });
        }
      } else {
        req.socketService.emitToUser(req.user.id, 'message:delete', {
          messageId,
          conversationId: msg.roomId,
          mode: 'me'
        });
      }
    }

    res.json({ success: true, messageId, mode, isDeleted: updatedMsg.isDeleted });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

const multer = require('multer');
const path = require('path');
const fs = require('fs');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = 'uploads/';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir);
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }
});

router.post('/', auth, upload.single('file'), async (req, res) => {
  try {
    const { content, conversationId, type } = req.body;

    if ((!content && !req.file) || !conversationId) {
      return res.status(400).json({ error: 'Missing content/file or conversationId' });
    }

    let conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { members: true }
    });
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });

    if (!conversation.members.some(m => m.id === req.user.id)) {
      return res.status(403).json({ error: 'Not authorized to send to this conversation' });
    }

    const msgData = {
      senderName: req.user.username,
      content: content || '',
      type: type || 'text',
      callDuration: req.body.callDuration,
      sender: { connect: { id: req.user.id } },
      conversation: { connect: { id: conversationId } }
    };

    if (req.file) {
      const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 4000}`;
      msgData.fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
      msgData.fileName = req.file.originalname;
      msgData.fileSize = req.file.size;

      if (!type) {
        if (req.file.mimetype.startsWith('image/')) msgData.type = 'image';
        else if (req.file.mimetype.startsWith('audio/')) msgData.type = 'audio';
        else msgData.type = 'file';
      }
    }

    const msg = await prisma.message.create({
      data: msgData,
      include: {
        sender: {
          select: { id: true, username: true, name: true, avatar: true }
        }
      }
    });

    await prisma.conversation.update({
        where: { id: conversationId },
        data: {
            lastMessageId: msg.id,
            updatedAt: new Date()
        }
    });

    const mappedMsg = { ...msg, _id: msg.id, senderId: { ...msg.sender, _id: msg.sender.id } };
    delete mappedMsg.sender;

    res.status(201).json(mappedMsg);

    if (req.io && req.socketService) {
      conversation.members.forEach(member => {
        req.socketService.emitToUser(member.id, 'message:new', mappedMsg);
      });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
